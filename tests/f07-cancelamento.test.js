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

before(async () => {
  const app = createApp({ db: openDb(":memory:"), workerMs: 30 });
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));

test("F07 cancelar estorna confirmado, cancela pendente e ignora o gateway", async () => {
  const login = await form("/login", {
    email: "ana.organizadora@catraca.local",
    password: "senha-organizador-a",
  });
  const cookie = (login.headers.getSetCookie?.() || []).map((item) => item.split(";")[0]).join("; ");
  const created = await form("/organizer/events", {
    name: "Cancelar",
    startsAt: nextMonthLocal(),
    location: "Bar",
    capacity: "5",
    price: "50,00",
  }, cookie);
  const id = created.headers.get("location").split("/").pop();
  await form(`/organizer/events/${id}/publish`, {}, cookie);
  const slow = await fetch(`${base}/api/partner/events/${id}/purchases`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": KEY },
    body: JSON.stringify({ buyerEmail: "lento@example.com", cardNumber: "4000000000000003" }),
  });
  const fast = await fetch(`${base}/api/partner/events/${id}/purchases`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": KEY },
    body: JSON.stringify({ buyerEmail: "rapido@example.com", cardNumber: "4000000000000001" }),
  });
  const pending = await slow.json();
  const confirmed = await fast.json();
  await new Promise((resolve) => setTimeout(resolve, 200));
  await form(`/organizer/events/${id}/cancel`, {}, cookie);
  const afterFast = await fetch(`${base}/api/partner/tickets/${confirmed.ticketId}`, { headers: { "x-api-key": KEY } });
  const afterSlow = await fetch(`${base}/api/partner/tickets/${pending.ticketId}`, { headers: { "x-api-key": KEY } });
  assert.equal((await afterFast.json()).status, "refunded");
  assert.equal((await afterSlow.json()).status, "cancelled");
  await new Promise((resolve) => setTimeout(resolve, 500));
  const later = await fetch(`${base}/api/partner/tickets/${pending.ticketId}`, { headers: { "x-api-key": KEY } });
  assert.equal((await later.json()).status, "cancelled");
  const home = await fetch(`${base}/`);
  assert.doesNotMatch(await home.text(), /Cancelar/);
  const edit = await form(`/organizer/events/${id}`, {
    name: "Não",
    startsAt: nextMonthLocal(),
    location: "Bar",
    capacity: "5",
    price: "50,00",
  }, cookie);
  assert.equal(edit.status, 409);
});

