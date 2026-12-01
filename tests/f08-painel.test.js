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

test("F08 receita usa o preço de cada compra e zera no estorno", async () => {
  const login = await form("/login", {
    email: "ana.organizadora@catraca.local",
    password: "senha-organizador-a",
  });
  const cookie = (login.headers.getSetCookie?.() || []).map((item) => item.split(";")[0]).join("; ");
  const created = await form("/organizer/events", {
    name: "Painel",
    startsAt: nextMonthLocal(),
    location: "Bar",
    capacity: "2",
    price: "100,00",
  }, cookie);
  const id = created.headers.get("location").split("/").pop();
  await form(`/organizer/events/${id}/publish`, {}, cookie);
  await fetch(`${base}/api/partner/events/${id}/purchases`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": KEY },
    body: JSON.stringify({ buyerEmail: "a@example.com", cardNumber: "4000000000000001" }),
  });
  await new Promise((resolve) => setTimeout(resolve, 200));
  await form(`/organizer/events/${id}`, {
    name: "Painel",
    startsAt: nextMonthLocal(),
    location: "Bar",
    capacity: "3",
    price: "150,00",
  }, cookie);
  await fetch(`${base}/api/partner/events/${id}/purchases`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": KEY },
    body: JSON.stringify({ buyerEmail: "b@example.com", cardNumber: "4000000000000001" }),
  });
  await new Promise((resolve) => setTimeout(resolve, 200));
  const panel = await fetch(`${base}/organizer/events/${id}`, { headers: { cookie } });
  const html = await panel.text();
  assert.match(html, /stat-confirmed">2/);
  assert.match(html, /stat-revenue">R\$ 250,00/);
  await form(`/organizer/events/${id}/cancel`, {}, cookie);
  const after = await fetch(`${base}/organizer/events/${id}`, { headers: { cookie } });
  const cancelled = await after.text();
  assert.match(cancelled, /stat-confirmed">0/);
  assert.match(cancelled, /stat-revenue">R\$ 0,00/);
  assert.match(cancelled, /stat-refunded">2/);
});

