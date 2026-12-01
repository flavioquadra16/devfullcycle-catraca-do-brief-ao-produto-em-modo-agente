import express from "express";
import { randomBytes, timingSafeEqual } from "node:crypto";
import {
  PARTNER_API_KEY,
  hashPassword,
  openDb,
  seed,
  verifyPassword,
} from "./db.js";
import {
  STATUS_LABEL,
  applyDuePayments,
  availableSeats,
  cancelEvent,
  checkIn,
  eventStats,
  formatBrl,
  isFuture,
  isValidEmail,
  newId,
  normalizeStartsAt,
  occupiedSeats,
  parseCapacity,
  parseReais,
  purchaseTicket,
} from "./domain.js";
import { escapeHtml, formatWhen, page } from "./html.js";

function safeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function loadUser(db, token) {
  if (!token) return null;
  return db
    .prepare(
      `SELECT users.* FROM sessions
       JOIN users ON users.id = sessions.user_id
       WHERE sessions.token = ?`
    )
    .get(token);
}

function readCookie(req, name) {
  const header = req.headers.cookie || "";
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return "";
}

export function createApp(options = {}) {
  const db = options.db ?? openDb(options.dataPath);
  seed(db);
  const app = express();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    if (!req.path.startsWith("/api/partner")) return next();
    const key = req.header("x-api-key") || "";
    if (!key || !safeEqual(key, PARTNER_API_KEY)) {
      return res.status(401).json({ error: "unauthorized" });
    }
    return next();
  });
  app.use(express.urlencoded({ extended: false }));
  app.use(express.json());

  app.use((req, res, next) => {
    req.user = loadUser(db, readCookie(req, "catraca_session"));
    next();
  });

  const timer = setInterval(() => applyDuePayments(db), options.workerMs ?? 100);
  if (typeof timer.unref === "function") timer.unref();
  app.locals.db = db;
  app.locals.timer = timer;

  app.get("/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.get("/", (req, res) => {
    const events = db
      .prepare(`SELECT * FROM events WHERE status = 'published' ORDER BY starts_at`)
      .all();
    const cards = events
      .map((event) => renderEventCard(db, event, req.user))
      .join("");
    res.type("html").send(
      page({
        title: "Vitrine",
        user: req.user,
        body: `<h1>Eventos</h1>${cards || "<p>Nenhum evento publicado.</p>"}`,
      })
    );
  });

  app.get("/signup", (req, res) => {
    res.type("html").send(
      page({
        title: "Criar conta",
        user: req.user,
        body: `<h1>Criar conta</h1>
          <form method="post" action="/signup">
            <label>Nome <input name="name" required></label>
            <label>E-mail <input name="email" type="email" required></label>
            <label>Senha <input name="password" type="password" required></label>
            <button type="submit">Criar conta</button>
          </form>`,
      })
    );
  });

  app.post("/signup", (req, res) => {
    const name = String(req.body.name ?? "").trim();
    const email = String(req.body.email ?? "").trim().toLowerCase();
    const password = String(req.body.password ?? "");
    if (!name || !isValidEmail(email) || password.length < 4) {
      return res.status(422).type("html").send(page({
        title: "Criar conta",
        user: req.user,
        body: `<p class="error">Dados inválidos.</p><p><a href="/signup">Voltar</a></p>`,
      }));
    }
    const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
    if (existing) {
      return res.status(409).type("html").send(page({
        title: "Criar conta",
        user: req.user,
        body: `<p class="error">E-mail já cadastrado.</p><p><a href="/login">Entrar</a></p>`,
      }));
    }
    const id = newId("usr");
    db.prepare(
      "INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, 'participant')"
    ).run(id, name, email, hashPassword(password));
    startSession(db, res, id);
    res.redirect("/me/tickets");
  });

  app.get("/login", (req, res) => {
    res.type("html").send(page({
      title: "Entrar",
      user: req.user,
      body: `<h1>Entrar</h1>
        <form method="post" action="/login">
          <label>E-mail <input name="email" type="email" required></label>
          <label>Senha <input name="password" type="password" required></label>
          <button type="submit">Entrar</button>
        </form>`,
    }));
  });

  app.post("/login", (req, res) => {
    const email = String(req.body.email ?? "").trim().toLowerCase();
    const password = String(req.body.password ?? "");
    const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).type("html").send(page({
        title: "Entrar",
        user: null,
        body: `<p class="error">E-mail ou senha inválidos.</p><p><a href="/login">Tentar de novo</a></p>`,
      }));
    }
    startSession(db, res, user.id);
    res.redirect(user.role === "organizer" ? "/organizer" : "/me/tickets");
  });

  app.post("/logout", (req, res) => {
    const token = readCookie(req, "catraca_session");
    if (token) db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
    res.setHeader("Set-Cookie", "catraca_session=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax");
    res.redirect("/");
  });

  app.get("/me/tickets", (req, res) => {
    if (!req.user || req.user.role !== "participant") {
      return res.status(403).type("html").send(restricted(req.user));
    }
    const tickets = db.prepare(
      `SELECT tickets.*, events.name AS event_name
       FROM tickets JOIN events ON events.id = tickets.event_id
       WHERE tickets.user_id = ?
       ORDER BY tickets.created_at DESC`
    ).all(req.user.id);
    const rows = tickets
      .map(
        (ticket) => `<article class="card">
          <h2>${escapeHtml(ticket.event_name)}</h2>
          <p>Status: <span class="ticket-status">${escapeHtml(STATUS_LABEL[ticket.status])}</span></p>
          <p>Código: <span class="ticket-code">${escapeHtml(ticket.code)}</span></p>
        </article>`
      )
      .join("");
    res.type("html").send(page({
      title: "Meus ingressos",
      user: req.user,
      body: `<h1>Meus ingressos</h1>${rows || "<p>Você ainda não comprou ingressos.</p>"}`,
    }));
  });

  app.post("/events/:id/purchase", (req, res) => {
    if (!req.user || req.user.role !== "participant") {
      return res.status(403).type("html").send(restricted(req.user));
    }
    const result = purchaseTicket(db, {
      eventId: req.params.id,
      buyerEmail: req.user.email,
      userId: req.user.id,
      cardNumber: String(req.body.cardNumber ?? "").replace(/\s/g, ""),
      channel: "web",
    });
    if (result.error === "sold_out") {
      return res.status(409).type("html").send(page({
        title: "Vitrine",
        user: req.user,
        body: `<h1>Compra</h1><p class="sold-out">Ingressos esgotados</p><p><a href="/">Voltar à vitrine</a></p>`,
      }));
    }
    if (result.error === "invalid_card") {
      return res.status(422).type("html").send(page({
        title: "Compra",
        user: req.user,
        body: `<p class="error">O cartão precisa ter 16 dígitos.</p><p><a href="/">Voltar</a></p>`,
      }));
    }
    if (result.error) {
      return res.status(404).type("html").send(page({
        title: "Compra",
        user: req.user,
        body: `<p class="error">Evento indisponível para compra.</p><p><a href="/">Voltar</a></p>`,
      }));
    }
    res.redirect("/me/tickets");
  });

  app.get("/organizer", (req, res) => {
    if (!req.user || req.user.role !== "organizer") {
      return res.status(403).type("html").send(restricted(req.user));
    }
    const events = db
      .prepare("SELECT * FROM events WHERE organizer_id = ? ORDER BY starts_at")
      .all(req.user.id);
    const list = events
      .map(
        (event) => `<li><a href="/organizer/events/${escapeHtml(event.id)}">${escapeHtml(event.name)}</a>
          <span>${escapeHtml(event.status)}</span></li>`
      )
      .join("");
    res.type("html").send(page({
      title: "Organizador",
      user: req.user,
      body: `<h1>Meus eventos</h1>
        <p><a href="/organizer/events/new">Criar evento</a></p>
        <ul>${list || "<li>Nenhum evento.</li>"}</ul>`,
    }));
  });

  app.get("/organizer/events/new", (req, res) => {
    if (!req.user || req.user.role !== "organizer") {
      return res.status(403).type("html").send(restricted(req.user));
    }
    res.type("html").send(page({
      title: "Novo evento",
      user: req.user,
      body: `<h1>Novo evento</h1>${eventForm("/organizer/events", {})}`,
    }));
  });

  app.post("/organizer/events", (req, res) => {
    if (!req.user || req.user.role !== "organizer") {
      return res.status(403).type("html").send(restricted(req.user));
    }
    const parsed = readEventForm(req.body);
    if (parsed.error) {
      return res.status(422).type("html").send(page({
        title: "Novo evento",
        user: req.user,
        body: `<p class="error">${escapeHtml(parsed.error)}</p>${eventForm("/organizer/events", req.body)}`,
      }));
    }
    const id = newId("evt");
    db.prepare(
      `INSERT INTO events (id, organizer_id, name, starts_at, location, capacity, price_cents, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'draft')`
    ).run(id, req.user.id, parsed.name, parsed.startsAt, parsed.location, parsed.capacity, parsed.priceCents);
    res.redirect(`/organizer/events/${id}`);
  });

  app.get("/organizer/events/:id", (req, res) => {
    const access = organizerEvent(db, req, res);
    if (!access) return;
    res.type("html").send(managementPage(db, req.user, access.event, ""));
  });

  app.post("/organizer/events/:id", (req, res) => {
    const access = organizerEvent(db, req, res);
    if (!access) return;
    if (access.event.status === "cancelled") {
      return res.status(409).type("html").send(managementPage(db, req.user, access.event, "Evento cancelado não pode ser editado."));
    }
    const parsed = readEventForm(req.body);
    if (parsed.error) {
      return res.status(422).type("html").send(managementPage(db, req.user, access.event, parsed.error));
    }
    const occupied = occupiedSeats(db, access.event.id);
    if (parsed.capacity < occupied) {
      return res.status(422).type("html").send(
        managementPage(db, req.user, access.event, "A lotação não pode ser menor que as vagas ocupadas.")
      );
    }
    db.prepare(
      `UPDATE events SET name = ?, starts_at = ?, location = ?, capacity = ?, price_cents = ? WHERE id = ?`
    ).run(parsed.name, parsed.startsAt, parsed.location, parsed.capacity, parsed.priceCents, access.event.id);
    const event = db.prepare("SELECT * FROM events WHERE id = ?").get(access.event.id);
    res.type("html").send(managementPage(db, req.user, event, "Evento atualizado."));
  });

  app.post("/organizer/events/:id/publish", (req, res) => {
    const access = organizerEvent(db, req, res);
    if (!access) return;
    if (access.event.status !== "draft") {
      return res.status(409).type("html").send(
        managementPage(db, req.user, access.event, "Só um rascunho pode ser publicado.")
      );
    }
    db.prepare("UPDATE events SET status = 'published' WHERE id = ? AND status = 'draft'").run(access.event.id);
    const event = db.prepare("SELECT * FROM events WHERE id = ?").get(access.event.id);
    res.type("html").send(managementPage(db, req.user, event, "Evento publicado."));
  });

  app.post("/organizer/events/:id/cancel", (req, res) => {
    const access = organizerEvent(db, req, res);
    if (!access) return;
    const result = cancelEvent(db, access.event.id);
    const event = db.prepare("SELECT * FROM events WHERE id = ?").get(access.event.id);
    if (result.error) {
      return res.status(409).type("html").send(managementPage(db, req.user, event, "Este evento não pode ser cancelado."));
    }
    res.type("html").send(managementPage(db, req.user, event, "Evento cancelado."));
  });

  app.post("/organizer/events/:id/checkin", (req, res) => {
    const access = organizerEvent(db, req, res);
    if (!access) return;
    const result = checkIn(db, access.event.id, req.body.code);
    const event = db.prepare("SELECT * FROM events WHERE id = ?").get(access.event.id);
    res.type("html").send(managementPage(db, req.user, event, "", result.message));
  });

  app.get("/api/partner/events", (_req, res) => {
    const events = db
      .prepare(`SELECT * FROM events WHERE status = 'published' ORDER BY starts_at`)
      .all();
    res.json(
      events.map((event) => ({
        id: event.id,
        name: event.name,
        startsAt: event.starts_at,
        priceCents: event.price_cents,
        availableSeats: availableSeats(db, event),
      }))
    );
  });

  app.post("/api/partner/events/:eventId/purchases", (req, res) => {
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(422).json({ error: "invalid_request" });
    }
    const buyerEmail = typeof body.buyerEmail === "string" ? body.buyerEmail.trim() : "";
    const cardNumber = typeof body.cardNumber === "string" ? body.cardNumber : "";
    if (!isValidEmail(buyerEmail) || !/^\d{16}$/.test(cardNumber) || body.buyerEmail == null || body.cardNumber == null) {
      return res.status(422).json({ error: "invalid_request" });
    }
    const result = purchaseTicket(db, {
      eventId: req.params.eventId,
      buyerEmail,
      userId: null,
      cardNumber,
      channel: "partner",
    });
    if (result.error === "event_not_available") return res.status(404).json({ error: "event_not_available" });
    if (result.error === "sold_out") return res.status(409).json({ error: "sold_out" });
    if (result.error) return res.status(422).json({ error: "invalid_request" });
    return res.status(202).json({
      ticketId: result.ticket.id,
      code: result.ticket.code,
      status: "pending",
    });
  });

  app.get("/api/partner/tickets/:ticketId", (req, res) => {
    const ticket = db.prepare("SELECT * FROM tickets WHERE id = ?").get(req.params.ticketId);
    if (!ticket) return res.status(404).json({ error: "ticket_not_found" });
    res.json({
      ticketId: ticket.id,
      code: ticket.code,
      eventId: ticket.event_id,
      status: ticket.status,
      checkedIn: Boolean(ticket.checked_in),
    });
  });

  app.use((error, req, res, next) => {
    if (error?.type === "entity.parse.failed" && req.path.startsWith("/api/partner")) {
      return res.status(422).json({ error: "invalid_request" });
    }
    return next(error);
  });

  return app;
}

function startSession(db, res, userId) {
  const token = randomBytes(24).toString("hex");
  db.prepare("INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)").run(token, userId, Date.now());
  res.setHeader("Set-Cookie", `catraca_session=${token}; HttpOnly; Path=/; SameSite=Lax`);
}

function restricted(user) {
  return page({
    title: "Acesso negado",
    user,
    body: `<h1>Área restrita a organizadores</h1><p>Você não tem acesso a esta área.</p>`,
  });
}

function organizerEvent(db, req, res) {
  if (!req.user || req.user.role !== "organizer") {
    res.status(403).type("html").send(restricted(req.user));
    return null;
  }
  const event = db.prepare("SELECT * FROM events WHERE id = ?").get(req.params.id);
  if (!event || event.organizer_id !== req.user.id) {
    res.status(404).type("html").send(page({
      title: "Evento",
      user: req.user,
      body: `<h1>Evento não encontrado</h1><p>Nenhum evento seu corresponde a este endereço.</p>`,
    }));
    return null;
  }
  return { event };
}

function readEventForm(body) {
  const name = String(body.name ?? "").trim();
  const location = String(body.location ?? "").trim();
  const startsAt = normalizeStartsAt(body.startsAt);
  const capacity = parseCapacity(body.capacity);
  const priceCents = parseReais(body.price);
  if (!name || !location) return { error: "Nome e local são obrigatórios." };
  if (!startsAt || !isFuture(startsAt)) return { error: "A data de início precisa estar no futuro." };
  if (!capacity) return { error: "A lotação precisa ser um inteiro maior ou igual a 1." };
  if (!priceCents) return { error: "O preço precisa ser maior que zero." };
  return { name, location, startsAt, capacity, priceCents };
}

function eventForm(action, values) {
  return `<form method="post" action="${action}">
    <label>Nome <input name="name" required value="${escapeHtml(values.name || "")}"></label>
    <label>Início <input name="startsAt" type="datetime-local" required value="${escapeHtml(String(values.startsAt || "").slice(0, 16))}"></label>
    <label>Local <input name="location" required value="${escapeHtml(values.location || "")}"></label>
    <label>Lotação <input name="capacity" required value="${escapeHtml(values.capacity || "")}"></label>
    <label>Preço (R$) <input name="price" required value="${escapeHtml(values.price || "")}"></label>
    <button type="submit">Salvar</button>
  </form>`;
}

function renderEventCard(db, event, user) {
  const seats = availableSeats(db, event);
  const buy = seats <= 0
    ? `<p class="sold-out">Ingressos esgotados</p>`
    : user?.role === "participant"
      ? `<form method="post" action="/events/${escapeHtml(event.id)}/purchase">
          <label>Cartão (16 dígitos) <input name="cardNumber" inputmode="numeric" required></label>
          <button type="submit">Comprar ingresso</button>
        </form>`
      : `<p><a href="/login">Entre</a> para comprar. ${seats} vaga(s).</p>`;
  return `<article class="card" data-event-id="${escapeHtml(event.id)}">
    <h2>${escapeHtml(event.name)}</h2>
    <p>${escapeHtml(formatWhen(event.starts_at))} · ${escapeHtml(event.location)}</p>
    <p>${formatBrl(event.price_cents)} · ${seats} vaga(s)</p>
    ${buy}
  </article>`;
}

function managementPage(db, user, event, notice, checkinMessage = "") {
  const stats = eventStats(db, event.id);
  const cancelled = event.status === "cancelled";
  const edit = cancelled
    ? `<p class="error">Evento cancelado não pode ser editado nem republicado.</p>`
    : `${eventForm(`/organizer/events/${event.id}`, {
        name: event.name,
        startsAt: event.starts_at,
        location: event.location,
        capacity: String(event.capacity),
        price: (event.price_cents / 100).toFixed(2).replace(".", ","),
      })}
      ${event.status === "draft" ? `<form method="post" action="/organizer/events/${event.id}/publish"><button type="submit">Publicar</button></form>` : ""}
      ${event.status === "published" ? `<form method="post" action="/organizer/events/${event.id}/cancel"><button type="submit">Cancelar evento</button></form>` : ""}`;
  const checkin = `<form method="post" action="/organizer/events/${event.id}/checkin">
      <label>Código do ingresso <input name="code" required></label>
      <button type="submit">Fazer check-in</button>
    </form>
    ${checkinMessage ? `<p class="checkin-result">${escapeHtml(checkinMessage)}</p>` : ""}`;
  return page({
    title: event.name,
    user,
    body: `<h1>${escapeHtml(event.name)}</h1>
      <p>Status do evento: <span class="event-status">${escapeHtml(event.status)}</span></p>
      ${notice ? `<p class="notice">${escapeHtml(notice)}</p>` : ""}
      <section class="card"><h2>Painel</h2>
        <dl>
          <dt>Confirmados</dt><dd class="stat-confirmed">${stats.confirmed}</dd>
          <dt>Pendentes</dt><dd class="stat-pending">${stats.pending}</dd>
          <dt>Check-ins</dt><dd class="stat-checkins">${stats.checkins}</dd>
          <dt>Vagas disponíveis</dt><dd class="stat-available">${stats.available}</dd>
          <dt>Receita</dt><dd class="stat-revenue">${formatBrl(stats.revenueCents)}</dd>
          <dt>Estornados</dt><dd class="stat-refunded">${stats.refunded}</dd>
        </dl>
      </section>
      <section class="card"><h2>Check-in</h2>${checkin}</section>
      <section class="card"><h2>Editar</h2>${edit}</section>`,
  });
}
