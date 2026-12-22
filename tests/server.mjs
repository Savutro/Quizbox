import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, cpSync, rmSync,readFileSync,writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const temp = mkdtempSync(join(tmpdir(), "quizbox-test-"));
const data = join(temp, "quiz-data");
const binary = join(temp, process.platform === "win32" ? "quizbox.exe" : "quizbox");
process.on("exit", () => rmSync(temp, { recursive: true, force: true }));
cpSync("quiz-data/variations/beispiel-quiz", join(data, "variations/beispiel-quiz"), { recursive: true });
cpSync("quiz-data/variations/template", join(data, "variations/template"), { recursive: true });
// Stress-test 50 simultaneous votes in a single standard team.
const fixture=join(data,"variations/beispiel-quiz/quiz-config.json");
const demo=JSON.parse(readFileSync(fixture,"utf8"));
demo.games.sync.maxParticipants=50;
writeFileSync(fixture,JSON.stringify(demo));
execFileSync("go", ["build", "-o", binary, "./cmd/quizbox"], { stdio: "inherit" });
const child = spawn(binary, ["-data", data, "-port", "18422"], { stdio: "inherit" });
process.on("SIGTERM", () => child.kill());
child.on("exit", (code) => {
  process.exitCode = code ?? 0;
});
