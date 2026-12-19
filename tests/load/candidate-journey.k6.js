import http from "k6/http";
import { check, fail, sleep } from "k6";

const baseUrl = (__ENV.BASE_URL || "").replace(/\/$/, "");
const track = __ENV.TRACK || "external-classic";
const targetVus = Number(__ENV.TARGET_VUS || "500");
const cookieFile = __ENV.CANDIDATE_COOKIES_FILE || "";
const duration = (name, fallback) => __ENV[name] || fallback;

if (!baseUrl) throw new Error("BASE_URL is required");
if (!cookieFile) throw new Error("CANDIDATE_COOKIES_FILE is required");
if (!Number.isInteger(targetVus) || targetVus < 1) throw new Error("TARGET_VUS must be a positive integer");

const candidateCookies = open(cookieFile)
  .split(/\r?\n/)
  .map(value => value.trim())
  .filter(Boolean);

if (candidateCookies.length < targetVus) {
  throw new Error(`Need ${targetVus} unique staging cookies; found ${candidateCookies.length}`);
}
if (new Set(candidateCookies).size !== candidateCookies.length) {
  throw new Error("Cookie file contains duplicate sessions; use one distinct candidate account per VU");
}

function uuid() {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, character => {
    const random = Math.floor(Math.random() * 16);
    return (character === "x" ? random : (random & 0x3) | 0x8).toString(16);
  });
}

function requestParams() {
  return {
    headers: {
      "Content-Type": "application/json",
      "Cookie": candidateCookies[__VU - 1]
    },
    tags: { candidate_vu: String(__VU) }
  };
}

function expectStatus(response, expected, label) {
  const passed = check(response, {
    [`${label}: status ${expected}`]: value => value.status === expected
  });
  if (!passed) {
    console.error(`${label} failed: status=${response.status} body=${String(response.body).slice(0, 500)}`);
  }
  return passed;
}

export const options = {
  scenarios: {
    candidate_journey: {
      executor: "ramping-vus",
      startVUs: 1,
      stages: [
        { duration: duration("BASELINE_DURATION", "5m"), target: Math.min(5, targetVus) },
        { duration: duration("SMALL_DURATION", "5m"), target: Math.min(25, targetVus) },
        { duration: duration("MEDIUM_DURATION", "10m"), target: Math.min(50, targetVus) },
        { duration: duration("LARGE_DURATION", "10m"), target: Math.min(100, targetVus) },
        { duration: duration("STRESS_DURATION", "10m"), target: Math.min(250, targetVus) },
        { duration: duration("TARGET_RAMP_DURATION", "5m"), target: targetVus },
        { duration: duration("TARGET_HOLD_DURATION", "15m"), target: targetVus },
        { duration: "2m", target: 0 }
      ],
      gracefulRampDown: "30s"
    }
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    checks: ["rate>0.99"]
  }
};

let activeSessionId;

export default function () {
  const params = requestParams();

  if (!activeSessionId) {
    const started = http.post(`${baseUrl}/api/practice-sessions`, JSON.stringify({ track }), params);
    if (!expectStatus(started, 201, "start session")) fail("Unable to start a staging practice session");
    activeSessionId = started.json("data.id");
    if (typeof activeSessionId !== "string" || !activeSessionId) fail("Start session response did not contain data.id");
  }

  const progressBefore = http.get(`${baseUrl}/api/candidate/progress?track=${encodeURIComponent(track)}`, params);
  if (!expectStatus(progressBefore, 200, "read progress")) sleep(1);

  const next = http.post(`${baseUrl}/api/practice-sessions/${activeSessionId}/questions/next`, "{}", params);
  if (!expectStatus(next, 200, "next question")) { sleep(1); return; }
  const issued = next.json("data");

  if (!issued || !issued.question) {
    const completed = http.post(`${baseUrl}/api/practice-sessions/${activeSessionId}/complete`, null, params);
    if (expectStatus(completed, 200, "complete session")) activeSessionId = undefined;
    sleep(1);
    return;
  }

  const options = issued.question.options;
  if (!Array.isArray(options) || options.length !== 4 || !options[0]?.id) {
    fail("Question response did not contain four valid options");
  }

  const answer = http.post(
    `${baseUrl}/api/practice-sessions/${activeSessionId}/answers`,
    JSON.stringify({
      deliveryId: issued.deliveryId,
      selectedOptionId: options[0].id,
      idempotencyKey: uuid()
    }),
    params
  );
  expectStatus(answer, 200, "submit answer");

  const progressAfter = http.get(`${baseUrl}/api/candidate/progress?track=${encodeURIComponent(track)}`, params);
  expectStatus(progressAfter, 200, "read updated progress");
  sleep(2 + Math.random() * 3);
}
