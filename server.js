const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");

const root = __dirname;
const dataPath = path.join(root, "records.json");
const port = Number(process.env.PORT) || 3000;
const maxBodyBytes = 5 * 1024 * 1024;
const sessionDurationMs = 8 * 60 * 60 * 1000;
const defaultCollegeName = "Sushila Devi Bansal College of Technology Indore";
const adminPassword = process.env.ADMIN_PASSWORD;
if (!adminPassword || adminPassword.length < 8) {
  console.error("Set ADMIN_PASSWORD to a password with at least 8 characters before starting the server.");
  process.exit(1);
}
const passwordSalt = crypto.randomBytes(16);
const adminPasswordHash = crypto.scryptSync(adminPassword, passwordSalt, 64);
const sessions = new Map();
const loginAttempts = new Map();
const publicFiles = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/style.css", ["style.css", "text/css; charset=utf-8"]],
  ["/script.js", ["script.js", "text/javascript; charset=utf-8"]],
  ["/campus.png", ["campus.png", "image/png"]]
]);

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(payload));
}

function readSessionToken(request) {
  const cookieHeader = request.headers.cookie || "";
  const sessionCookie = cookieHeader.split(";").map(value => value.trim())
    .find(value => value.startsWith("scholarmark_session="));
  return sessionCookie ? sessionCookie.slice("scholarmark_session=".length) : "";
}

function isAuthenticated(request) {
  const token = readSessionToken(request);
  const expiresAt = sessions.get(token);
  if (!expiresAt) return false;
  if (expiresAt <= Date.now()) {
    sessions.delete(token);
    return false;
  }
  return true;
}

function sameOrigin(request) {
  const origin = request.headers.origin;
  if (!origin || !request.headers.host) return false;
  try {
    return new URL(origin).host === request.headers.host;
  } catch {
    return false;
  }
}

async function readData() {
  try {
    const data = JSON.parse(await fs.readFile(dataPath, "utf8"));
    data.collegeName = normalizeCollegeName(data.collegeName);
    return data;
  } catch (error) {
    if (error.code === "ENOENT") return { records: [], collegeName: defaultCollegeName, notice: "", noticeDate: "" };
    throw error;
  }
}

function normalizeCollegeName(value) {
  const name = typeof value === "string" ? value.trim() : "";
  return !name || name.toLowerCase() === "government college" ? defaultCollegeName : name;
}

function currentDate() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function readRequestBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let bodySize = 0;
    let tooLarge = false;
    request.on("data", chunk => {
      if (tooLarge) return;
      bodySize += chunk.length;
      if (bodySize > maxBodyBytes) {
        tooLarge = true;
        const error = new Error("Request body exceeds the 5 MB limit");
        error.statusCode = 413;
        reject(error);
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      if (tooLarge) return;
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        const error = new Error("Request body must contain valid JSON");
        error.statusCode = 400;
        reject(error);
      }
    });
    request.on("error", reject);
  });
}

function validateData(data) {
  if (!data || !Array.isArray(data.records) || typeof data.collegeName !== "string") {
    return "Expected records and collegeName";
  }
  if (data.records.length > 50000 || data.collegeName.length > 200 ||
      (data.notice !== undefined && (typeof data.notice !== "string" || data.notice.length > 500)) ||
      (data.noticeUpdated !== undefined && typeof data.noticeUpdated !== "boolean")) {
    return "Record count, college name, or notice is invalid or too long";
  }
  for (const record of data.records) {
    if (!record || typeof record !== "object" ||
        typeof record.name !== "string" || typeof record.roll !== "string" ||
        !Array.isArray(record.subjects) || record.subjects.length > 100) {
      return "Student record format is invalid";
    }
    for (const subject of record.subjects) {
      if (!subject || typeof subject.name !== "string" || !Number.isFinite(Number(subject.marks))) {
        return "Subject data is invalid";
      }
    }
  }
  return null;
}

const server = http.createServer(async (request, response) => {
  try {
    const requestUrl = new URL(request.url, `http://${request.headers.host || "localhost"}`);
    if (requestUrl.pathname === "/api/session" && request.method === "GET") {
      sendJson(response, 200, { authenticated: isAuthenticated(request) });
      return;
    }
    if (requestUrl.pathname === "/api/login" && request.method === "POST") {
      if (!sameOrigin(request)) {
        sendJson(response, 403, { error: "Login request origin is not allowed" });
        return;
      }
      const clientAddress = request.socket.remoteAddress || "unknown";
      const attempt = loginAttempts.get(clientAddress);
      if (attempt && attempt.blockedUntil > Date.now()) {
        response.setHeader("Retry-After", Math.ceil((attempt.blockedUntil - Date.now()) / 1000));
        sendJson(response, 429, { error: "Too many login attempts. Try again later." });
        return;
      }
      const credentials = await readRequestBody(request);
      const suppliedPassword = typeof credentials.password === "string" ? credentials.password : "";
      if (suppliedPassword.length > 1024) {
        sendJson(response, 400, { error: "Password is too long" });
        return;
      }
      const suppliedHash = crypto.scryptSync(suppliedPassword, passwordSalt, 64);
      if (!crypto.timingSafeEqual(suppliedHash, adminPasswordHash)) {
        const failures = (attempt && attempt.failures || 0) + 1;
        loginAttempts.set(clientAddress, {
          failures,
          blockedUntil: failures >= 5 ? Date.now() + 15 * 60 * 1000 : 0
        });
        sendJson(response, 401, { error: "Incorrect admin password" });
        return;
      }
      loginAttempts.delete(clientAddress);
      for (const [token, expiresAt] of sessions) {
        if (expiresAt <= Date.now()) sessions.delete(token);
      }
      const currentSessionToken = crypto.randomBytes(32).toString("hex");
      sessions.set(currentSessionToken, Date.now() + sessionDurationMs);
      response.setHeader("Set-Cookie", `scholarmark_session=${currentSessionToken}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${sessionDurationMs / 1000}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`);
      sendJson(response, 200, { authenticated: true });
      return;
    }
    if (requestUrl.pathname === "/api/logout" && request.method === "POST") {
      if (!sameOrigin(request)) {
        sendJson(response, 403, { error: "Logout request origin is not allowed" });
        return;
      }
      sessions.delete(readSessionToken(request));
      response.setHeader("Set-Cookie", `scholarmark_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${process.env.NODE_ENV === "production" ? "; Secure" : ""}`);
      sendJson(response, 200, { authenticated: false });
      return;
    }
    if (requestUrl.pathname === "/api/data" && request.method === "GET") {
      sendJson(response, 200, await readData());
      return;
    }
    if (requestUrl.pathname === "/api/data" && request.method === "POST") {
      if (!sameOrigin(request)) {
        sendJson(response, 403, { error: "Save request origin is not allowed" });
        return;
      }
      if (!isAuthenticated(request)) {
        sendJson(response, 401, { error: "Admin login required" });
        return;
      }
      const data = await readRequestBody(request);
      const validationError = validateData(data);
      if (validationError) {
        sendJson(response, 400, { error: validationError });
        return;
      }
      const currentData = await readData();
      const nextNotice = typeof data.notice === "string" ? data.notice.trim() : currentData.notice || "";
      const noticeChanged = data.noticeUpdated === true || nextNotice !== (currentData.notice || "");
      const savedData = {
        records: data.records,
        collegeName: normalizeCollegeName(data.collegeName),
        notice: nextNotice,
        noticeDate: nextNotice ? (noticeChanged ? currentDate() : currentData.noticeDate || currentDate()) : ""
      };
      const temporaryPath = `${dataPath}.${process.pid}.tmp`;
      await fs.writeFile(temporaryPath, JSON.stringify(savedData, null, 2), "utf8");
      await fs.rename(temporaryPath, dataPath);
      sendJson(response, 200, savedData);
      return;
    }

    const publicFile = publicFiles.get(requestUrl.pathname);
    if (request.method !== "GET" || !publicFile) {
      sendJson(response, 404, { error: "Not found" });
      return;
    }
    const [fileName, contentType] = publicFile;
    const content = await fs.readFile(path.join(root, fileName));
    response.writeHead(200, { "Content-Type": contentType });
    response.end(content);
  } catch (error) {
    if (!response.headersSent) sendJson(response, error.statusCode || 500, { error: error.message });
    else response.destroy(error);
  }
});

server.listen(port, () => {
  console.log(`ScholarMark is running at http://localhost:${port}`);
});
