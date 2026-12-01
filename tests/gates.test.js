import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp } from "../src/app.js";
import { openDb } from "../src/db.js";
import { planGateway } from "../src/domain.js";

process.env.GATEWAY_FAST = "1";

const ORG_A = { email: "ana.organizadora@catraca.local", password: "senha-organizador-a" };
const ORG_B = { email: "bruno.organizador@catraca.local", password: "senha-organizador-b" };
const PART = { email: "participante@catraca.local", password: "senha-participante" };
const KEY = "catraca-partner-dev-key";

let base;
let server;
let db;

function nextMonthLocal() {
  const date = new Date();
  date.setMonth(date.getMonth() + 1);
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T21:00`;
}

function yesterdayLocal() {
  const date = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T21:00`;
}

async function form(path, fields, cookie = "") {
  return fetch(`${base}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      cookie,
    },
    body: new URLSearchParams(fields),
    redirect: "manual",
  });
}

async function login(email, password) {
  const response = await form("/login", { email, password });
  const cookie = (response.headers.getSetCookie?.() || [])
    .map((item) => item.split(";")[0])
    .join("; ");
  assert.ok(cookie.includes("catraca_session"), `login falhou para ${email}: ${response.status}`);
  return cookie;
}

async function html(path, cookie = "") {
  const response = await fetch(`${base}${path}`, { headers: { cookie } });
  return { response, text: await response.text() };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function createDraft(cookie, overrides = {}) {
  const response = await form("/organizer/events", {
    name: overrides.name || "Evento teste",
    startsAt: overrides.startsAt || nextMonthLocal(),
    location: overrides.location || "Porão",
    capacity: String(overrides.capacity ?? 2),
    price: overrides.price || "100,00",
  }, cookie);
  assert.equal(response.status, 302, await response.text());
  const location = response.headers.get("location");
  return location.split("/").pop();
}

before(async () => {
  db = openDb(":memory:");
  const app = createApp({ db, workerMs: 30 });
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
});

test("rascunho fica fora da vitrine e da API; data passada é rejeitada", async () => {
  const org = await login(ORG_A.email, ORG_A.password);
  const past = await form("/organizer/events", {
    name: "Ontem",
    startsAt: yesterdayLocal(),
    location: "Bar",
    capacity: "10",
    price: "10,00",
  }, org);
  assert.equal(past.status, 422);
  assert.match(await past.text(), /futuro/);

  const id = await createDraft(org, { name: "Jazz no Porão", capacity: 2, price: "100,00" });
  const home = await html("/");
  assert.equal(home.response.status, 200);
  assert.doesNotMatch(home.text, /Jazz no Porão/);
  const listed = await fetch(`${base}/api/partner/events`, { headers: { "x-api-key": KEY } });
  assert.deepEqual(await listed.json(), []);

  const published = await form(`/organizer/events/${id}/publish`, {}, org);
  assert.equal(published.status, 200);
  const after = await html("/");
  assert.match(after.text, /Jazz no Porão/);
  const api = await fetch(`${base}/api/partner/events`, { headers: { "x-api-key": KEY } });
  const events = await api.json();
  const event = events.find((item) => item.id === id);
  assert.ok(event);
  assert.equal(event.availableSeats, 2);
  assert.equal(event.priceCents, 10000);
  assert.match(event.startsAt, /T21:00:00-03:00$/);
});

test("compra da vitrine confirma, ocupa vaga e recusa libera", async () => {
  const org = await login(ORG_A.email, ORG_A.password);
  const id = await createDraft(org, { name: "Workshop", capacity: 1, price: "80,00" });
  await form(`/organizer/events/${id}/publish`, {}, org);

  const signup = await form("/signup", {
    name: "Ana Participante",
    email: "ana.compra@example.com",
    password: "senha-ana",
  });
  const cookie = (signup.headers.getSetCookie?.() || []).map((item) => item.split(";")[0]).join("; ");
  const bought = await form(`/events/${id}/purchase`, { cardNumber: "4000000000000001" }, cookie);
  assert.equal(bought.status, 302);
  const pending = await html("/me/tickets", cookie);
  assert.match(pending.text, /Workshop/);
  assert.match(pending.text, /pendente/);
  assert.match(pending.text, /Código:/);
  const code = pending.text.match(/ticket-code">([A-Z0-9]+)/)[1];

  const during = await fetch(`${base}/api/partner/events`, { headers: { "x-api-key": KEY } });
  const blocked = (await during.json()).find((item) => item.id === id);
  assert.equal(blocked.availableSeats, 0);

  await sleep(200);
  const confirmed = await html("/me/tickets", cookie);
  assert.match(confirmed.text, /confirmado/);

  const declined = await fetch(`${base}/api/partner/events/${id}/purchases`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": KEY },
    body: JSON.stringify({ buyerEmail: "lento@example.com", cardNumber: "4000000000000002" }),
  });
  assert.equal(declined.status, 409);
  const home = await html("/", cookie);
  assert.match(home.text, /Ingressos esgotados/);

  const event2 = await createDraft(org, { name: "Recusa", capacity: 1, price: "30,00" });
  await form(`/organizer/events/${event2}/publish`, {}, org);
  const hold = await fetch(`${base}/api/partner/events/${event2}/purchases`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": KEY },
    body: JSON.stringify({ buyerEmail: "hold@example.com", cardNumber: "4000000000000002" }),
  });
  assert.equal(hold.status, 202);
  const zero = (await (await fetch(`${base}/api/partner/events`, { headers: { "x-api-key": KEY } })).json())
    .find((item) => item.id === event2);
  assert.equal(zero.availableSeats, 0);
  await sleep(250);
  const freed = (await (await fetch(`${base}/api/partner/events`, { headers: { "x-api-key": KEY } })).json())
    .find((item) => item.id === event2);
  assert.equal(freed.availableSeats, 1);
  assert.ok(code);
});

test("preço vigente, painel, check-in e isolamento do organizador", async () => {
  const orgA = await login(ORG_A.email, ORG_A.password);
  const id = await createDraft(orgA, { name: "Show Painel", capacity: 2, price: "100,00" });
  await form(`/organizer/events/${id}/publish`, {}, orgA);
  const buyer = await login(PART.email, PART.password);
  await form(`/events/${id}/purchase`, { cardNumber: "4000000000000001" }, buyer);
  const mine = await html("/me/tickets", buyer);
  const code1 = mine.text.match(/ticket-code">([A-Z0-9]+)/)[1];
  await sleep(200);

  const slow = await fetch(`${base}/api/partner/events/${id}/purchases`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": KEY },
    body: JSON.stringify({ buyerEmail: "t2@example.com", cardNumber: "4000000000000004" }),
  });
  assert.equal(slow.status, 202);
  const slowBody = await slow.json();
  const sold = await fetch(`${base}/api/partner/events/${id}/purchases`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": KEY },
    body: JSON.stringify({ buyerEmail: "t-extra@example.com", cardNumber: "4000000000000001" }),
  });
  assert.equal(sold.status, 409);
  assert.deepEqual(await sold.json(), { error: "sold_out" });
  const vitrine = await html("/", buyer);
  assert.match(vitrine.text, /Ingressos esgotados/);

  await sleep(500);
  const declined = await fetch(`${base}/api/partner/tickets/${slowBody.ticketId}`, { headers: { "x-api-key": KEY } });
  assert.equal((await declined.json()).status, "declined");

  const t3 = await fetch(`${base}/api/partner/events/${id}/purchases`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": KEY },
    body: JSON.stringify({ buyerEmail: "t3@example.com", cardNumber: "4000000000000001" }),
  });
  assert.equal(t3.status, 202);
  await sleep(200);

  const shrink = await form(`/organizer/events/${id}`, {
    name: "Show Painel",
    startsAt: nextMonthLocal(),
    location: "Porão",
    capacity: "1",
    price: "100,00",
  }, orgA);
  assert.equal(shrink.status, 422);
  assert.match(await shrink.text(), /vagas ocupadas/);

  const grown = await form(`/organizer/events/${id}`, {
    name: "Show Painel",
    startsAt: nextMonthLocal(),
    location: "Porão",
    capacity: "3",
    price: "150,00",
  }, orgA);
  assert.equal(grown.status, 200);
  const t4 = await fetch(`${base}/api/partner/events/${id}/purchases`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": KEY },
    body: JSON.stringify({ buyerEmail: "t4@example.com", cardNumber: "4000000000000001" }),
  });
  assert.equal(t4.status, 202);
  await sleep(200);
  const panel = await html(`/organizer/events/${id}`, orgA);
  assert.match(panel.text, /stat-confirmed">3/);
  assert.match(panel.text, /stat-pending">0/);
  assert.match(panel.text, /stat-checkins">0/);
  assert.match(panel.text, /stat-available">0/);
  assert.match(panel.text, /stat-revenue">R\$ 350,00/);
  assert.match(panel.text, /stat-refunded">0/);

  const ok = await form(`/organizer/events/${id}/checkin`, { code: code1 }, orgA);
  assert.match(await ok.text(), /Entrada liberada/);
  const again = await form(`/organizer/events/${id}/checkin`, { code: code1 }, orgA);
  assert.match(await again.text(), /Ingresso já utilizado/);
  const notConfirmed = await form(`/organizer/events/${id}/checkin`, { code: slowBody.code }, orgA);
  assert.match(await notConfirmed.text(), /Ingresso não confirmado/);
  const missing = await form(`/organizer/events/${id}/checkin`, { code: "ZZZZZZZZ" }, orgA);
  assert.match(await missing.text(), /Ingresso inválido para este evento/);
  const checked = await html(`/organizer/events/${id}`, orgA);
  assert.match(checked.text, /stat-checkins">1/);

  const orgB = await login(ORG_B.email, ORG_B.password);
  const listB = await html("/organizer", orgB);
  assert.doesNotMatch(listB.text, /Show Painel/);
  const direct = await html(`/organizer/events/${id}`, orgB);
  assert.equal(direct.response.status, 404);
  assert.doesNotMatch(direct.text, /Show Painel/);
  assert.doesNotMatch(direct.text, /stat-confirmed/);

  const visitor = await html(`/organizer/events/${id}`);
  assert.equal(visitor.response.status, 403);
  assert.doesNotMatch(visitor.text, /Show Painel/);
  const participant = await html(`/organizer/events/${id}`, buyer);
  assert.equal(participant.response.status, 403);
  assert.doesNotMatch(participant.text, /Show Painel/);

  const e2 = await createDraft(orgB, { name: "Evento B", capacity: 1, price: "20,00" });
  await form(`/organizer/events/${e2}/publish`, {}, orgB);
  const c3res = await fetch(`${base}/api/partner/events/${e2}/purchases`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": KEY },
    body: JSON.stringify({ buyerEmail: "c3@example.com", cardNumber: "4000000000000001" }),
  });
  const c3 = await c3res.json();
  const foreign = await form(`/organizer/events/${id}/checkin`, { code: c3.code }, orgA);
  assert.match(await foreign.text(), /Ingresso inválido para este evento/);
});

test("cancelamento estorna, ignora gateway atrasado e sai da vitrine", async () => {
  const org = await login(ORG_A.email, ORG_A.password);
  const id = await createDraft(org, { name: "Evento Cancelável", capacity: 5, price: "50,00" });
  await form(`/organizer/events/${id}/publish`, {}, org);
  const slow = await fetch(`${base}/api/partner/events/${id}/purchases`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": KEY },
    body: JSON.stringify({ buyerEmail: "t5@example.com", cardNumber: "4000000000000003" }),
  });
  const fast = await fetch(`${base}/api/partner/events/${id}/purchases`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": KEY },
    body: JSON.stringify({ buyerEmail: "t6@example.com", cardNumber: "4000000000000001" }),
  });
  const t5 = await slow.json();
  const t6 = await fast.json();
  await sleep(200);
  const confirmed = await fetch(`${base}/api/partner/tickets/${t6.ticketId}`, { headers: { "x-api-key": KEY } });
  assert.equal((await confirmed.json()).status, "confirmed");
  const cancel = await form(`/organizer/events/${id}/cancel`, {}, org);
  assert.match(await cancel.text(), /Evento cancelado/);
  const gone = await html("/");
  assert.doesNotMatch(gone.text, /Evento Cancelável/);
  const api = await fetch(`${base}/api/partner/events`, { headers: { "x-api-key": KEY } });
  assert.equal((await api.json()).some((item) => item.id === id), false);
  const blocked = await fetch(`${base}/api/partner/events/${id}/purchases`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": KEY },
    body: JSON.stringify({ buyerEmail: "depois@example.com", cardNumber: "4000000000000001" }),
  });
  assert.equal(blocked.status, 404);
  assert.deepEqual(await blocked.json(), { error: "event_not_available" });

  const refunded = await fetch(`${base}/api/partner/tickets/${t6.ticketId}`, { headers: { "x-api-key": KEY } });
  const cancelled = await fetch(`${base}/api/partner/tickets/${t5.ticketId}`, { headers: { "x-api-key": KEY } });
  assert.equal((await refunded.json()).status, "refunded");
  assert.equal((await cancelled.json()).status, "cancelled");

  const edit = await form(`/organizer/events/${id}`, {
    name: "Não pode",
    startsAt: nextMonthLocal(),
    location: "Porão",
    capacity: "5",
    price: "50,00",
  }, org);
  assert.equal(edit.status, 409);
  assert.match(await edit.text(), /não pode ser editado/);

  await sleep(500);
  const still = await fetch(`${base}/api/partner/tickets/${t5.ticketId}`, { headers: { "x-api-key": KEY } });
  assert.equal((await still.json()).status, "cancelled");
  const check = await form(`/organizer/events/${id}/checkin`, { code: t6.code }, org);
  assert.match(await check.text(), /Evento cancelado/);
  const panel = await html(`/organizer/events/${id}`, org);
  assert.match(panel.text, /stat-confirmed">0/);
  assert.match(panel.text, /stat-pending">0/);
  assert.match(panel.text, /stat-checkins">0/);
  assert.match(panel.text, /stat-available">0/);
  assert.match(panel.text, /stat-revenue">R\$ 0,00/);
  assert.match(panel.text, /stat-refunded">1/);
});

test("30 compras simultâneas ocupam exatamente a lotação, duas vezes", async () => {
  const org = await login(ORG_A.email, ORG_A.password);
  for (const name of ["Carga A", "Carga B"]) {
    const id = await createDraft(org, { name, capacity: 5, price: "10,00" });
    await form(`/organizer/events/${id}/publish`, {}, org);
    const results = await Promise.all(
      Array.from({ length: 30 }, (_, index) =>
        fetch(`${base}/api/partner/events/${id}/purchases`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-api-key": KEY },
          body: JSON.stringify({ buyerEmail: `carga${index}@example.com`, cardNumber: "4000000000000001" }),
        })
      )
    );
    const codes = results.map((response) => response.status).sort();
    assert.equal(codes.filter((code) => code === 202).length, 5, name);
    assert.equal(codes.filter((code) => code === 409).length, 25, name);
    await sleep(250);
    const panel = await html(`/organizer/events/${id}`, org);
    assert.match(panel.text, /stat-confirmed">5/);
    assert.match(panel.text, /stat-available">0/);
  }
});

test("contrato de autenticação e erros da API de parceiros", async () => {
  const paths = [
    ["/api/partner/events", { method: "GET" }],
    ["/api/partner/events/evt_missing/purchases", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ buyerEmail: "a@example.com", cardNumber: "4000000000000001" }),
    }],
    ["/api/partner/tickets/tkt_missing", { method: "GET" }],
  ];
  for (const [path, options] of paths) {
    const missing = await fetch(`${base}${path}`, options);
    assert.equal(missing.status, 401);
    assert.deepEqual(await missing.json(), { error: "unauthorized" });
    const wrong = await fetch(`${base}${path}`, {
      ...options,
      headers: { ...(options.headers || {}), "x-api-key": "errada" },
    });
    assert.equal(wrong.status, 401);
    assert.deepEqual(await wrong.json(), { error: "unauthorized" });
  }
  const org = await login(ORG_A.email, ORG_A.password);
  const id = await createDraft(org, { name: "Erros API", capacity: 2, price: "10,00" });
  await form(`/organizer/events/${id}/publish`, {}, org);
  const invalid = await fetch(`${base}/api/partner/events/${id}/purchases`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": KEY },
    body: JSON.stringify({ buyerEmail: "a@example.com", cardNumber: "123" }),
  });
  assert.equal(invalid.status, 422);
  assert.deepEqual(await invalid.json(), { error: "invalid_request" });
  const missingTicket = await fetch(`${base}/api/partner/tickets/tkt_nao_existe`, {
    headers: { "x-api-key": KEY },
  });
  assert.equal(missingTicket.status, 404);
  assert.deepEqual(await missingTicket.json(), { error: "ticket_not_found" });
  const draft = await createDraft(org, { name: "Ainda rascunho", capacity: 2, price: "10,00" });
  const hidden = await fetch(`${base}/api/partner/events/${draft}/purchases`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": KEY },
    body: JSON.stringify({ buyerEmail: "a@example.com", cardNumber: "4000000000000001" }),
  });
  assert.equal(hidden.status, 404);
  assert.deepEqual(await hidden.json(), { error: "event_not_available" });
});

test("atraso padrão do gateway segue a tabela do brief", () => {
  const fast = planGateway("4000000000000001", {});
  const slow = planGateway("4000000000000003", {});
  const other = planGateway("4000000000000099", {});
  assert.equal(fast.approve, true);
  assert.ok(fast.delayMs >= 2000 && fast.delayMs <= 5000);
  assert.equal(slow.approve, true);
  assert.ok(slow.delayMs >= 30000 && slow.delayMs <= 40000);
  assert.equal(other.approve, false);
  assert.ok(other.delayMs >= 2000 && other.delayMs <= 5000);
  assert.equal(planGateway("4000000000000004", {}).approve, false);
  assert.equal(planGateway("4000000000000002", {}).approve, false);
});
