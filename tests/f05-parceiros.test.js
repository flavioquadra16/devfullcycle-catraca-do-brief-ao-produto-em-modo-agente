// Wave 5 integrada em paralelo.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp } from "../src/app.js";
import { openDb } from "../src/db.js";

process.env.GATEWAY_FAST = "1";

const KEY = "catraca-partner-dev-key";
let base;
let server;

function nextMonthLocal() {
  const date = new Date();
  date.setMonth(date.getMonth() + 1);
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T21:00`;
}

async function form(path, fields, cookie = "") {
  return fetch(`${base}${path}`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", cookie },
    body: new URLSearchParams(fields),
    redirect: "manual",
  });
}

async function login() {
  const response = await form("/login", {
    email: "ana.organizadora@catraca.local",
    password: "senha-organizador-a",
  });
  return (response.headers.getSetCookie?.() || []).map((item) => item.split(";")[0]).join("; ");
}

before(async () => {
  const app = createApp({ db: openDb(":memory:"), workerMs: 30 });
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));

test("F05 a API de parceiros exige chave e vende no evento publicado", async () => {
  const missing = await fetch(`${base}/api/partner/events`);
  assert.equal(missing.status, 401);
  assert.deepEqual(await missing.json(), { error: "unauthorized" });

  const cookie = await login();
  const created = await form("/organizer/events", {
    name: "Parceiro",
    startsAt: nextMonthLocal(),
    location: "Bar",
    capacity: "2",
    price: "10,00",
  }, cookie);
  const id = created.headers.get("location").split("/").pop();
  const draft = await fetch(`${base}/api/partner/events/${id}/purchases`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": KEY },
    body: JSON.stringify({ buyerEmail: "ana@example.com", cardNumber: "4000000000000001" }),
  });
  assert.equal(draft.status, 404);
  assert.deepEqual(await draft.json(), { error: "event_not_available" });

  await form(`/organizer/events/${id}/publish`, {}, cookie);
  const bought = await fetch(`${base}/api/partner/events/${id}/purchases`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": KEY },
    body: JSON.stringify({ buyerEmail: "ana@example.com", cardNumber: "4000000000000001" }),
  });
  assert.equal(bought.status, 202);
  const body = await bought.json();
  assert.equal(body.status, "pending");
  const ticket = await fetch(`${base}/api/partner/tickets/${body.ticketId}`, {
    headers: { "x-api-key": KEY },
  });
  assert.equal(ticket.status, 200);
  const listed = await fetch(`${base}/api/partner/events`, { headers: { "x-api-key": KEY } });
  assert.equal((await listed.json()).find((event) => event.id === id).availableSeats, 1);
});

