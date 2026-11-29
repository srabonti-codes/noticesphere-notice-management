import webpush from "web-push";
import prisma from "../Config/prismaClient.js";

export const getPushConfiguration = () => {
    const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY } = process.env;
    if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return null;

    return {
        publicKey: VAPID_PUBLIC_KEY,
        subject: process.env.VAPID_SUBJECT || "mailto:admin@noticesphere.app",
        privateKey: VAPID_PRIVATE_KEY,
    };
};

export const sendPushToUsers = async (userIds, payload) => {
    const configuration = getPushConfiguration();
    if (!configuration || userIds.length === 0) {
        return { sent: 0, failed: 0, configured: Boolean(configuration) };
    }

    webpush.setVapidDetails(
        configuration.subject,
        configuration.publicKey,
        configuration.privateKey,
    );

    const subscriptions = await prisma.pushSubscription.findMany({
        where: { userId: { in: userIds } },
    });
    const results = await Promise.allSettled(
        subscriptions.map(async (subscription) => {
            try {
                await webpush.sendNotification(
                    {
                        endpoint: subscription.endpoint,
                        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
                    },
                    JSON.stringify(payload),
                    { TTL: 60 * 60 },
                );
                return true;
            } catch (error) {
                if (error.statusCode === 404 || error.statusCode === 410) {
                    await prisma.pushSubscription.deleteMany({
                        where: { endpoint: subscription.endpoint },
                    });
                    return false;
                }
                console.error("Web push delivery failed:", error);
                throw error;
            }
        }),
    );

    const sent = results.filter((result) => result.status === "fulfilled" && result.value).length;
    const failed = results.length - sent;
    return { sent, failed, configured: true };
};
