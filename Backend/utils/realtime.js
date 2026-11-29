import { WebSocketServer, WebSocket } from "ws";
import jwt from "jsonwebtoken";

const clientsByUser = new Map();
let webSocketServer;

const send = (client, payload) => {
    if (client.readyState === WebSocket.OPEN) {
        client.send(JSON.stringify(payload));
    }
};

export const initializeRealtime = (server, allowedOrigins) => {
    webSocketServer = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
    const acceptedOrigins = new Set(allowedOrigins);

    server.on("upgrade", (request, socket, head) => {
        const requestUrl = new URL(request.url, `http://${request.headers.host}`);
        const origin = request.headers.origin;
        if (requestUrl.pathname !== "/ws" || !origin || !acceptedOrigins.has(origin)) {
            socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
            socket.destroy();
            return;
        }

        const token = request.headers.cookie
            ?.split(";")
            .map((item) => item.trim())
            .find((item) => item.startsWith("token="))
            ?.slice("token=".length);
        let userId;
        try {
            const decoded = jwt.verify(decodeURIComponent(token || ""), process.env.JWT_SECRET);
            userId = decoded.id;
        } catch {
            socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
            socket.destroy();
            return;
        }
        if (!userId || !process.env.JWT_SECRET) {
            socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
            socket.destroy();
            return;
        }

        webSocketServer.handleUpgrade(request, socket, head, (client) => {
            client.userId = userId;
            const clients = clientsByUser.get(userId) || new Set();
            clients.add(client);
            clientsByUser.set(userId, clients);
            client.isAlive = true;
            client.on("pong", () => { client.isAlive = true; });
            client.on("close", () => {
                clients.delete(client);
                if (clients.size === 0) clientsByUser.delete(userId);
            });
            send(client, { event: "connected" });
        });
    });

    const heartbeat = setInterval(() => {
        for (const client of webSocketServer.clients) {
            if (client.isAlive === false) {
                client.terminate();
                continue;
            }
            client.isAlive = false;
            client.ping();
        }
    }, 30_000);
    webSocketServer.on("close", () => clearInterval(heartbeat));
    return webSocketServer;
};

export const sendRealtimeToUser = (userId, payload) => {
    for (const client of clientsByUser.get(userId) || []) send(client, payload);
};

export const sendRealtimeToUsers = (userIds, payload) => {
    for (const userId of userIds) sendRealtimeToUser(userId, payload);
};
