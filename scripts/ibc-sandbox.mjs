#!/opt/homebrew/opt/node@22/bin/node
// Mac mini only. Keep the service account token inside the existing Keychain helper.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
	existsSync,
	mkdtempSync,
	rmSync,
	readFileSync,
	realpathSync,
	renameSync,
	statSync,
	writeFileSync
} from "node:fs";
import { createServer } from "node:net";
import { userInfo } from "node:os";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const { homedir, username } = userInfo();
const PATH =
	"/opt/homebrew/opt/node@22/bin:/opt/homebrew/opt/postgresql@16/bin:/opt/homebrew/bin:/usr/bin:/bin";
const origin = "http://127.0.0.1:5198";
const events =
	"checkout.session.completed,checkout.session.expired,refund.created,refund.updated,refund.failed";
const accountHash = "c673dd7379592a7ffd20fa863294a6cf9dfddf94100754c8129e92140dbb930c";
function run(command, args, env) {
	const result = spawnSync(command, args, {
		env,
		encoding: "utf8",
		timeout: 30000,
		stdio: ["ignore", "pipe", "pipe"]
	});
	if (result.status !== 0) throw new Error("Command failed");
	return result.stdout;
}
async function sandboxKey() {
	const env = { PATH, HOME: homedir, USER: username };
	const op = homedir + "/.local/bin/opsa";
	if (JSON.parse(run(op, ["whoami", "--format=json"], env)).user_type !== "SERVICE_ACCOUNT")
		throw new Error();
	const item = JSON.parse(
		run(op, ["item", "get", "Stripe | API", "--vault", "Agent", "--format=json"], env)
	);
	const keys = item.fields.filter((f) => /^(sk|rk)_test_[A-Za-z0-9]+$/.test(f.value));
	if (keys.length !== 1) throw new Error();
	const key = keys[0].value;
	const response = await fetch("https://api.stripe.com/v1/account", {
		headers: { Authorization: "Bearer " + key },
		redirect: "error",
		signal: AbortSignal.timeout(8000)
	});
	if (
		!response.ok ||
		createHash("sha256")
			.update((await response.json()).id)
			.digest("hex") !== accountHash
	)
		throw new Error();
	return key;
}
const drive = "/Volumes/PRO-G40";
const library = drive + "/MacMini/Development/Library";
const data = library + "/ibc-shop-sandbox-pg16";

function prepareLedger(env) {
	// Never initialize on the internal drive or adopt an unrelated cluster.
	const device = statSync(drive).dev;
	if (
		device === statSync("/Volumes").dev ||
		realpathSync(library) !== library ||
		statSync(library).dev !== device ||
		statSync(process.cwd()).dev !== device
	)
		throw new Error();
	if (!existsSync(data)) {
		// Publish only a complete cluster. A concurrent first launch cannot overwrite it.
		const staging = mkdtempSync(library + "/.ibc-init-");
		try {
			run(
				"initdb",
				["-U", "ibc_test", "--auth-local=trust", "--auth-host=reject", "-E", "UTF8", "--locale=C"],
				{ ...env, PGDATA: staging }
			);
			writeFileSync(staging + "/IBC_SANDBOX", accountHash, { flag: "wx", mode: 0o600 });
			renameSync(staging, data);
		} catch (cause) {
			rmSync(staging, { recursive: true, force: true });
			throw cause;
		}
	}
	const info = statSync(data);
	if (
		realpathSync(data) !== data ||
		info.dev !== device ||
		info.uid !== process.getuid() ||
		(info.mode & 0o077) !== 0 ||
		readFileSync(data + "/PG_VERSION", "utf8").trim() !== "16" ||
		readFileSync(data + "/IBC_SANDBOX", "utf8") !== accountHash
	)
		throw new Error();
}

let stage = "Node 22 and arguments";
async function main() {
	if (
		process.versions.node.split(".")[0] !== "22" ||
		process.argv.length > 3 ||
		(process.argv[2] && process.argv[2] !== "--check")
	)
		throw new Error();
	stage = "1Password service account or IBC sandbox identity";
	const key = await sandboxKey();
	console.log("Verified the existing 1Password service account and IBC Stripe sandbox.");
	if (process.argv[2] === "--check") return;
	stage = "checking for conflicting local environment files";
	if (
		[".env", ".env.local", ".env.development", ".env.development.local"].some((p) => existsSync(p))
	)
		throw new Error();
	const temp = mkdtempSync("/tmp/ibc-shop-");
	const env = { PATH, HOME: temp, LC_ALL: "C", PGDATA: data };
	let pg = false,
		listener,
		shop,
		stopping = false;
	const stop = () => {
		stopping = true;
		shop?.kill();
		listener?.kill();
	};
	process.once("SIGTERM", stop);
	process.once("SIGINT", stop);
	try {
		stage = "checking the private IBC sandbox ledger on PRO-G40";
		prepareLedger(env);
		stage = "starting the persistent sandbox database (check for another running launcher)";
		run(
			"pg_ctl",
			[
				"-o",
				"-c listen_addresses= -p 55483 -k " + temp,
				"-l",
				temp + "/postgres.log",
				"-w",
				"start"
			],
			env
		);
		pg = true;
		stage = "updating the local ledger schema";
		run(
			"psql",
			[
				"-X",
				"--single-transaction",
				"-h",
				temp,
				"-p",
				"55483",
				"-U",
				"ibc_test",
				"-d",
				"postgres",
				"-v",
				"ON_ERROR_STOP=1",
				"-f",
				"src/lib/server/shop-prototype/sandbox.sql"
			],
			env
		);
		stage = "checking that loopback port 5198 is free";
		const probe = createServer();
		probe.listen(5198, "127.0.0.1");
		await once(probe, "listening");
		probe.close();
		await once(probe, "close");
		if (stopping) return;
		stage = "starting the Stripe listener";
		listener = spawn(
			"/opt/homebrew/bin/stripe",
			[
				"listen",
				"--events",
				events,
				"--forward-to",
				origin + "/shop-prototype/webhook",
				"--color",
				"off"
			],
			{
				env: { PATH, HOME: temp, STRIPE_API_KEY: key, STRIPE_CLI_TELEMETRY_OPTOUT: "1" },
				stdio: ["ignore", "pipe", "pipe"]
			}
		);
		let signing,
			output = "";
		for (const stream of [listener.stdout, listener.stderr])
			stream.on("data", (chunk) => {
				if (signing) return;
				output = (output + chunk).slice(-8192);
				signing = output.match(/whsec_[a-zA-Z0-9]+(?=\s|\()/)?.[0];
				if (signing) output = "";
			});
		const closed = once(listener, "close");
		for (let i = 0; !stopping && !signing && listener.exitCode === null && i < 200; i++)
			await delay(100);
		if (stopping) return;
		if (!signing || listener.exitCode !== null) throw new Error();
		stage = "running the loopback shop and signed webhook listener";
		shop = spawn(
			process.execPath,
			[
				"node_modules/vite/bin/vite.js",
				"dev",
				"--host",
				"127.0.0.1",
				"--port",
				"5198",
				"--strictPort"
			],
			{
				env: {
					PATH,
					HOME: temp,
					IBC_SHOP_PROTOTYPE: "1",
					IBC_SHOP_TEST_PORT: "55483",
					IBC_SHOP_SOCKET_DIR: temp,
					IBC_STRIPE_TEST_SECRET: key,
					IBC_STRIPE_TEST_WEBHOOK_SECRET: signing
				},
				stdio: "ignore"
			}
		);
		const exited = once(shop, "exit");
		await Promise.race([
			closed,
			exited,
			(async () => {
				for (let i = 0; !stopping && i < 60; i++) {
					await delay(250);
					if (shop.exitCode !== null || stopping) return;
					const r = await fetch(origin + "/shop-prototype", {
						redirect: "error",
						signal: AbortSignal.timeout(5000)
					}).catch(() => null);
					if (r?.ok) {
						console.log(
							"IBC sandbox ready at " +
								origin +
								"/shop-prototype (persistent local stock and orders)."
						);
						return Promise.race([closed, exited]);
					}
				}
			})()
		]);
		if (!stopping) throw new Error();
	} finally {
		stop();
		if (pg) run("pg_ctl", ["-m", "fast", "-w", "stop"], env);
		rmSync(temp, { recursive: true, force: true });
	}
}
main().catch(() => {
	console.error("IBC sandbox stopped while " + stage + ".");
	process.exitCode = 1;
});
