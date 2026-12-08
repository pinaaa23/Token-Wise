import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const envPath = path.resolve(process.cwd(), ".env");
const examplePath = path.resolve(process.cwd(), ".env.example");

if (fs.existsSync(envPath)) {
  console.log(".env already exists; keeping existing configuration.");
  process.exit(0);
}

if (!fs.existsSync(examplePath)) {
  console.error(".env.example not found.");
  process.exit(1);
}

const generatedKey = crypto.randomBytes(32).toString("hex");
const template = fs.readFileSync(examplePath, "utf8");
const content = template.replace(
  /TOKENWISE_ENCRYPTION_KEY="[^"]*"/,
  `TOKENWISE_ENCRYPTION_KEY="${generatedKey}"`
);

fs.writeFileSync(envPath, content, "utf8");
console.log("Created .env with a fresh 32-byte TOKENWISE_ENCRYPTION_KEY.");
