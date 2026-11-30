import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const envVarName = process.argv[2];

if (!envVarName) {
  console.error("Usage: npx tsx scripts/getEnv.ts <ENV_VAR_NAME>");
  process.exit(1);
}

function getFromEnvFile(varName: string): string | null {
  for (const name of [".env.local", ".env"]) {
    const envPath = join(process.cwd(), name);
    if (!existsSync(envPath)) continue;
    const hit = readEnvFile(envPath, varName);
    if (hit) return hit;
  }
  return null;
}

function readEnvFile(envPath: string, varName: string): string | null {
  const content = readFileSync(envPath, "utf-8");
  const lines = content.split("\n");

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("#") || !trimmed) continue;

    const eqIndex = trimmed.indexOf("=");
    if (eqIndex === -1) continue;

    const key = trimmed.slice(0, eqIndex);
    let value = trimmed.slice(eqIndex + 1);

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (key === varName) {
      return value;
    }
  }

  return null;
}

async function main() {
  console.log(`Getting ${envVarName}...`);

  const fileValue = getFromEnvFile(envVarName);

  if (fileValue) {
    console.log(fileValue);
  } else {
    console.error(`Could not find ${envVarName} in .env.local or .env`);
    process.exit(1);
  }
}

main().catch(console.error);
