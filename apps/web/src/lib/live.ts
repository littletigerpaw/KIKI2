"use client";

import type { LiveHost } from "@kiki-studio/editor";
import { API_URL } from "./config";
import { getEmail } from "./session";

/**
 * KIKI Studio live editing over a WebSocket to KIKI's API: signs in with the first message (never in the address),
 * reconnects with a growing wait if the connection drops, and pings so proxies keep it open.
 */
export function liveHost(sitePath: string): LiveHost {
  return {
    connect(on) {
      let ws: WebSocket | null = null;
      let closed = false;
      let tries = 0;
      let ping: ReturnType<typeof setInterval> | undefined;
      let retry: ReturnType<typeof setTimeout> | undefined;
      const url = `${API_URL.replace(/^http/, "ws")}${sitePath}/live`;
      const open = () => {
        if (closed) return;
        on.status("connecting");
        const socket = new WebSocket(url);
        ws = socket;
        socket.onopen = () => {
          const email = getEmail();
          socket.send(JSON.stringify({ type: "auth", token: email ? `Bearer dev:${email}` : "" }));
          ping = setInterval(() => socket.readyState === WebSocket.OPEN && socket.send('{"type":"ping"}'), 25_000);
        };
        socket.onmessage = (e) => {
          let m: { type?: string; [k: string]: unknown };
          try { m = JSON.parse(String(e.data)); } catch { return; }
          if (m.type === "welcome") { tries = 0; on.status("live"); on.welcome(m.you as never, m.people as never); }
          else if (m.type === "joined") on.joined(m.person as never);
          else if (m.type === "where") on.where(m.person as never);
          else if (m.type === "left") on.left(String(m.id));
          else if (m.type === "patch") on.patch(m.patch as never);
        };
        socket.onclose = (e) => {
          clearInterval(ping);
          if (closed) return;
          on.status("offline");
          if (e.code === 4401 || e.code === 4429) return; // not allowed, or the room is full: don't keep trying
          retry = setTimeout(open, Math.min(30_000, 1000 * 2 ** tries++));
        };
      };
      open();
      const send = (msg: unknown) => {
        if (ws?.readyState !== WebSocket.OPEN) return false;
        ws.send(JSON.stringify(msg));
        return true;
      };
      return {
        sendPatch: (patch) => send({ type: "patch", patch }),
        sendWhere: (where) => { send({ type: "where", where }); },
        close: () => { closed = true; clearTimeout(retry); clearInterval(ping); ws?.close(); },
      };
    },
  };
}
