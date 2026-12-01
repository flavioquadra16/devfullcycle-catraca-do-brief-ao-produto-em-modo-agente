import { randomBytes } from "node:crypto";
import { withImmediate } from "./db.js";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function newId(prefix) {
  return `${prefix}_${randomBytes(4).toString("hex")}`;
}

export function newCode(db) {
  for (let i = 0; i < 8; i += 1) {
    const bytes = randomBytes(8);
    let code = "";
    for (let n = 0; n < 8; n += 1) code += CODE_ALPHABET[bytes[n] % CODE_ALPHABET.length];
    const exists = db.prepare("SELECT 1 FROM tickets WHERE code = ?").get(code);
    if (!exists) return code;
  }
  throw new Error("não foi possível gerar código de ingresso");
}

export function parseReais(input) {
  let value = String(input ?? "").trim().replace(/\s/g, "").replace(/^R\$/i, "");
  if (!value) return null;
  if (value.includes(",") && value.includes(".")) value = value.replace(/\./g, "").replace(",", ".");
  else if (value.includes(",")) value = value.replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return Math.round(amount * 100);
}

export function parseCapacity(input) {
  if (!/^\d+$/.test(String(input ?? "").trim())) return null;
  const capacity = Number(input);
  if (!Number.isInteger(capacity) || capacity < 1) return null;
  return capacity;
}

export function normalizeStartsAt(input) {
  const raw = String(input ?? "").trim();
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw)) return `${raw}:00-03:00`;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(raw)) return `${raw}-03:00`;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/.test(raw)) return raw;
  return null;
}

export function isFuture(startsAt, now = Date.now()) {
  const time = Date.parse(startsAt);
  return Number.isFinite(time) && time > now;
}

export function formatBrl(cents) {
  const negative = cents < 0;
  const absolute = Math.abs(cents);
  const whole = Math.floor(absolute / 100);
  const fraction = String(absolute % 100).padStart(2, "0");
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${negative ? "-" : ""}R$ ${grouped},${fraction}`;
}

export const STATUS_LABEL = {
  pending: "pendente",
  confirmed: "confirmado",
  declined: "recusado",
  cancelled: "cancelado",
  refunded: "estornado",
};

export function planGateway(cardNumber, env = process.env, now = Date.now()) {
  const last4 = cardNumber.slice(-4);
  let approve = false;
  let min = 2000;
  let max = 5000;
  if (last4 === "0001") approve = true;
  else if (last4 === "0002") approve = false;
  else if (last4 === "0003") {
    approve = true;
    min = 30000;
    max = 40000;
  } else if (last4 === "0004") {
    approve = false;
    min = 30000;
    max = 40000;
  }
  if (env.GATEWAY_FAST === "1") {
    if (min >= 30000) {
      min = 250;
      max = 400;
    } else {
      min = 40;
      max = 80;
    }
  }
  const delayMs = min + Math.floor(Math.random() * (max - min + 1));
  return { approve, delayMs, dueAt: now + delayMs };
}

export function occupiedSeats(db, eventId) {
  return db
    .prepare(
      `SELECT COUNT(*) AS n FROM tickets
       WHERE event_id = ? AND status IN ('pending', 'confirmed')`
    )
    .get(eventId).n;
}

export function availableSeats(db, event) {
  if (!event || event.status === "cancelled") return 0;
  return Math.max(0, event.capacity - occupiedSeats(db, event.id));
}

export function purchaseTicket(db, input) {
  const cardNumber = String(input.cardNumber ?? "");
  if (!/^\d{16}$/.test(cardNumber)) return { error: "invalid_card" };
  const gateway = planGateway(cardNumber);
  const now = Date.now();

  return withImmediate(db, () => {
    const event = db.prepare("SELECT * FROM events WHERE id = ?").get(input.eventId);
    if (!event || event.status !== "published") return { error: "event_not_available" };
    const occupied = occupiedSeats(db, event.id);
    if (occupied >= event.capacity) return { error: "sold_out" };
    const ticket = {
      id: newId("tkt"),
      code: newCode(db),
      eventId: event.id,
      buyerEmail: input.buyerEmail,
      userId: input.userId ?? null,
      channel: input.channel,
      status: "pending",
      priceCents: event.price_cents,
    };
    db.prepare(
      `INSERT INTO tickets (
        id, event_id, code, buyer_email, user_id, channel, status, price_cents,
        checked_in, gateway_approve, gateway_due_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, 0, ?, ?, ?)`
    ).run(
      ticket.id,
      event.id,
      ticket.code,
      ticket.buyerEmail,
      ticket.userId,
      ticket.channel,
      event.price_cents,
      gateway.approve ? 1 : 0,
      gateway.dueAt,
      now
    );
    return { ticket };
  });
}

export function applyDuePayments(db, now = Date.now()) {
  const due = db
    .prepare(
      `SELECT id FROM tickets WHERE status = 'pending' AND gateway_due_at <= ?`
    )
    .all(now);
  for (const row of due) {
    withImmediate(db, () => {
      const ticket = db.prepare("SELECT * FROM tickets WHERE id = ?").get(row.id);
      if (!ticket || ticket.status !== "pending") return;
      const event = db.prepare("SELECT * FROM events WHERE id = ?").get(ticket.event_id);
      if (!event || event.status === "cancelled") return;
      const next = ticket.gateway_approve ? "confirmed" : "declined";
      db.prepare(
        "UPDATE tickets SET status = ? WHERE id = ? AND status = 'pending'"
      ).run(next, ticket.id);
    });
  }
}

export function cancelEvent(db, eventId) {
  return withImmediate(db, () => {
    const event = db.prepare("SELECT * FROM events WHERE id = ?").get(eventId);
    if (!event || event.status !== "published") return { error: "not_cancellable" };
    db.prepare("UPDATE events SET status = 'cancelled' WHERE id = ?").run(eventId);
    const refunded = db
      .prepare("UPDATE tickets SET status = 'refunded' WHERE event_id = ? AND status = 'confirmed'")
      .run(eventId);
    const cancelled = db
      .prepare("UPDATE tickets SET status = 'cancelled' WHERE event_id = ? AND status = 'pending'")
      .run(eventId);
    return { ok: true, refunded: refunded.changes, cancelled: cancelled.changes };
  });
}

export function checkIn(db, eventId, code) {
  const normalized = String(code ?? "").trim().toUpperCase();
  return withImmediate(db, () => {
    const event = db.prepare("SELECT * FROM events WHERE id = ?").get(eventId);
    if (!event) return { error: "missing_event" };
    const ticket = db.prepare("SELECT * FROM tickets WHERE code = ?").get(normalized);
    if (!ticket || ticket.event_id !== event.id) {
      return { message: "Ingresso inválido para este evento" };
    }
    if (event.status === "cancelled") return { message: "Evento cancelado" };
    if (ticket.status !== "confirmed") return { message: "Ingresso não confirmado" };
    if (ticket.checked_in) return { message: "Ingresso já utilizado" };
    db.prepare("UPDATE tickets SET checked_in = 1 WHERE id = ? AND checked_in = 0").run(ticket.id);
    return { message: "Entrada liberada" };
  });
}

export function eventStats(db, eventId) {
  const event = db.prepare("SELECT * FROM events WHERE id = ?").get(eventId);
  const tickets = db.prepare("SELECT status, checked_in, price_cents FROM tickets WHERE event_id = ?").all(eventId);
  const count = (status) => tickets.filter((ticket) => ticket.status === status).length;
  const confirmed = tickets.filter((ticket) => ticket.status === "confirmed");
  return {
    confirmed: confirmed.length,
    pending: count("pending"),
    checkins: confirmed.filter((ticket) => ticket.checked_in).length,
    available: availableSeats(db, event),
    revenueCents: confirmed.reduce((sum, ticket) => sum + ticket.price_cents, 0),
    refunded: count("refunded"),
  };
}

export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email ?? "").trim());
}
