import { spawn } from "node:child_process";

const TIMEOUT_MS = 5000;
const MAX_LINES = parseInt(process.argv[2] || "50", 10);

const proc = spawn(
  "docker",
  ["compose", "-f", "docker-compose.prod.yml", "logs", "--tail", String(MAX_LINES), "api"],
  {
    stdio: ["ignore", "pipe", "pipe"],
    cwd: process.cwd(),
    shell: true,
  },
);

let lineCount = 0;

proc.stdout.on("data", (data: Buffer) => {
  const text = data.toString();
  const lines = text.split("\n");
  for (const line of lines) {
    if (line.trim()) {
      console.log(line);
      if (!line.startsWith("Watching logs")) {
        lineCount++;
      }
    }
  }
});

proc.stderr.on("data", (data: Buffer) => {
  process.stderr.write(data);
});

setTimeout(() => {
  proc.kill("SIGTERM");
  if (lineCount === 0) {
    console.log("(No recent log entries)");
  }
  process.exit(0);
}, TIMEOUT_MS);

proc.on("error", err => {
  console.error("Failed to start docker logs:", err.message);
  process.exit(1);
});
