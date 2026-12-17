import { lookup } from "node:dns";
import net from "node:net";
import tls from "node:tls";
import { Agent, type buildConnector } from "undici";

const DEFAULT_CONNECT_TIMEOUT_MS = 4_000;
const MAX_PARALLEL_IPS = 6;

function createMultiIpConnector(
  connectTimeoutMs: number = DEFAULT_CONNECT_TIMEOUT_MS,
): buildConnector.connector {
  return (options, callback) => {
    const isTls = options.protocol === "https:";
    const port = Number(options.port) || (isTls ? 443 : 80);
    const servername = options.servername || options.hostname;

    lookup(options.hostname, { all: true }, (dnsErr, rawAddresses) => {
      if (dnsErr || !rawAddresses || rawAddresses.length === 0) {
        callback(
          dnsErr ??
            new Error(`DNS lookup tidak mengembalikan IP untuk ${options.hostname}`),
          null,
        );
        return;
      }

      const unique = new Map<string, { address: string; family: number }>();
      for (const entry of rawAddresses) {
        if (!unique.has(entry.address)) {
          unique.set(entry.address, entry);
        }
        if (unique.size >= MAX_PARALLEL_IPS) break;
      }

      const targets = Array.from(unique.values());
      const pendingSockets = new Set<net.Socket | tls.TLSSocket>();

      let settled = false;
      let remaining = targets.length;
      let lastError: Error = new Error(
        `Gagal terhubung ke ${options.hostname}:${port}`,
      );

      const destroyOthers = (winner?: net.Socket | tls.TLSSocket) => {
        for (const sock of pendingSockets) {
          if (sock === winner) continue;
          sock.destroy();
        }
        pendingSockets.clear();
      };

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        destroyOthers();
        callback(
          new Error(
            `Koneksi ke ${options.hostname}:${port} timeout setelah ${connectTimeoutMs}ms`,
          ),
          null,
        );
      }, connectTimeoutMs);

      for (const { address, family } of targets) {
        const socket: net.Socket | tls.TLSSocket = isTls
          ? tls.connect({
              host: address,
              port,
              servername,
              ALPNProtocols: ["http/1.1"],
            })
          : net.connect({
              host: address,
              port,
              family,
            });

        socket.setNoDelay(true);
        socket.setKeepAlive(true, 60_000);
        pendingSockets.add(socket);

        const onError = (err: Error) => {
          pendingSockets.delete(socket);
          if (settled) return;

          lastError = err;
          remaining -= 1;

          if (remaining === 0) {
            settled = true;
            clearTimeout(timer);
            callback(lastError, null);
          }
        };

        const onWin = () => {
          if (settled) {
            socket.destroy();
            return;
          }

          settled = true;
          clearTimeout(timer);
          socket.removeListener("error", onError);
          destroyOthers(socket);
          callback(null, socket);
        };

        socket.on("error", onError);
        if (isTls) {
          socket.once("secureConnect", onWin);
        } else {
          socket.once("connect", onWin);
        }
      }
    });
  };
}

/**
 * HTTP Agent khusus untuk Discord REST API yang merace koneksi ke semua IP
 * hasil DNS lookup secara paralel. Menghindari hang 10-15 detik bila sebagian
 * IP Discord/Cloudflare di-drop atau lambat pada ISP tertentu.
 */
export function createResilientRestAgent(): Agent {
  return new Agent({
    connect: createMultiIpConnector(DEFAULT_CONNECT_TIMEOUT_MS),
    keepAliveTimeout: 30_000,
    keepAliveMaxTimeout: 60_000,
    connections: 10,
  });
}
