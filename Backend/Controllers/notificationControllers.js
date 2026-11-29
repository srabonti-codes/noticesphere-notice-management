import prisma from '../Config/prismaClient.js';
import { getPushConfiguration, sendPushToUsers } from '../utils/pushNotifications.js';
import { canReceiveNotice } from '../utils/noticeAudience.js';
import { sendRealtimeToUser, sendRealtimeToUsers } from '../utils/realtime.js';

const getNotificationTitle = (type) => ({
    'new-notice': 'New campus notice',
    'updated-notice': 'Notice updated',
    'like-notice': 'Your notice was liked',
    'comment-notice': 'New comment on your notice',
    'reply-comment': 'New reply to your comment',
    'share-notice': 'Your notice was shared',
}[type] || 'NoticeSphere update');

const getNotificationLink = (noticeId) => noticeId ? `/view-notice/${noticeId}` : '/notifications';

const sendNotificationPush = async (userId, notification) => {
    try {
        await sendPushToUsers([userId], {
            title: getNotificationTitle(notification.type),
            body: (notification.text || 'Open NoticeSphere to view the update.').slice(0, 180),
            url: getNotificationLink(notification.noticeId),
            icon: '/Display/noticesphere.png',
            tag: notification.noticeId ? `notice-${notification.noticeId}` : `notification-${notification.id}`,
        });
    } catch (error) {
        console.error('Push notification delivery failed:', error);
    }
};

export const getUserNotifications = async (req, res) => {
    try {
        const userId = req.user.id;
        const { filter } = req.query;
        const notifications = await prisma.notification.findMany({
            where: {
                userId,
                ...(filter === 'read' ? { isRead: true } : {}),
                ...(filter === 'unread' ? { isRead: false } : {}),
            },
            include: {
                fromUser: { select: { firstName: true, lastName: true, avatar: true, role: true } },
                notice: {
                    select: {
                        id: true,
                        text: true,
                        image: true,
                        category: true,
                        target: true,
                        session: true,
                        department: true,
                        section: true,
                        createdAt: true,
                    },
                },
            },
            orderBy: { createdAt: 'desc' },
        });

        const formattedNotifications = await Promise.all(notifications.map(async (notification) => {
            const noticeId = notification.noticeId;
            const [totalComments, totalLikes, totalShares] = noticeId
                ? await Promise.all([
                    prisma.noticeComment.count({ where: { noticeId } }),
                    prisma.noticeLike.count({ where: { noticeId } }),
                    prisma.noticeShare.count({ where: { noticeId } }),
                ])
                : [0, 0, 0];
            const mainText = {
                'new-notice': 'published a new notice:',
                'updated-notice': 'updated a notice:',
                'like-notice': 'liked your notice on',
                'comment-notice': 'commented:',
                'reply-comment': 'replied to your comment on',
                'like-comment': 'liked your comment regarding',
                'share-notice': 'shared your notice',
            }[notification.type] || 'updated';
            const link = getNotificationLink(noticeId);

            return {
                id: notification.id,
                type: notification.type,
                user: `${notification.fromUser?.firstName || 'Unknown'} ${notification.fromUser?.lastName || ''}`.trim(),
                avatar: notification.fromUser?.avatar || notification.avatar || 'Fallback/avatar.png',
                role: notification.fromUser?.role || 'student',
                mainText,
                highlight: ['comment-notice', 'reply-comment', 'like-comment'].includes(notification.type)
                    ? notification.text
                    : notification.notice?.text || notification.text,
                noticeDetails: {
                    image: notification.notice?.image || null,
                    category: notification.notice?.category || null,
                    target: notification.notice?.target || null,
                    session: notification.notice?.session || null,
                    department: notification.notice?.department || null,
                    section: notification.notice?.section || null,
                    createdAt: notification.notice?.createdAt || null,
                },
                time: `${Math.floor((Date.now() - new Date(notification.createdAt).getTime()) / 3600000)}h ago`,
                totalComments,
                totalLikes,
                totalShares,
                isRead: notification.isRead,
                link: notification.type === 'reply-comment' || notification.type === 'like-comment'
                    ? `${link}#comment-${noticeId}`
                    : link,
            };
        }));

        const [unreadCount, totalNotifications] = await Promise.all([
            prisma.notification.count({ where: { userId, isRead: false } }),
            prisma.notification.count({ where: { userId } }),
        ]);
        res.json({ totalNotifications, unreadCount, notifications: formattedNotifications });
    } catch (error) {
        console.error('getUserNotifications error:', error);
        res.status(500).json({ message: 'Error fetching notifications' });
    }
};

export const markNotificationAsRead = async (req, res) => {
    try {
        const { notificationId } = req.params;
        const userId = req.user.id;
        if (!notificationId) return res.status(400).json({ message: 'Notification ID is required' });

        const notification = await prisma.notification.findUnique({ where: { id: notificationId } });
        if (!notification) return res.status(404).json({ message: 'Notification not found' });
        if (notification.userId !== userId) return res.status(403).json({ message: 'Not authorized' });

        const updatedNotification = await prisma.notification.update({
            where: { id: notificationId },
            data: { isRead: true },
        });
        sendRealtimeToUser(userId, { event: 'notification.read', notificationId });
        res.status(200).json({ message: 'Notification marked as read', notification: updatedNotification });
    } catch (error) {
        console.error('markNotificationAsRead error:', error);
        res.status(500).json({ message: 'Error updating notification' });
    }
};

export const getPushStatus = async (req, res) => {
    try {
        const configuration = getPushConfiguration();
        res.json({
            enabled: Boolean(configuration),
            publicKey: configuration?.publicKey || null,
        });
    } catch (error) {
        console.error('getPushStatus error:', error);
        res.status(500).json({ message: 'Unable to load push notification settings' });
    }
};

export const savePushSubscription = async (req, res) => {
    try {
        if (!getPushConfiguration()) {
            return res.status(503).json({ message: 'Push notifications are not configured on the server' });
        }
        const { endpoint, keys } = req.body;
        if (typeof endpoint !== 'string' || typeof keys?.p256dh !== 'string' || typeof keys?.auth !== 'string') {
            return res.status(400).json({ message: 'A valid push subscription is required' });
        }

        let parsedEndpoint;
        try {
            parsedEndpoint = new URL(endpoint);
        } catch {
            return res.status(400).json({ message: 'Invalid push endpoint' });
        }
        if (parsedEndpoint.protocol !== 'https:') {
            return res.status(400).json({ message: 'Push endpoint must use HTTPS' });
        }

        await prisma.pushSubscription.upsert({
            where: { endpoint },
            create: { endpoint, p256dh: keys.p256dh, auth: keys.auth, userId: req.user.id },
            update: { p256dh: keys.p256dh, auth: keys.auth, userId: req.user.id },
        });
        res.status(201).json({ message: 'Device notifications enabled' });
    } catch (error) {
        console.error('savePushSubscription error:', error);
        res.status(500).json({ message: 'Unable to save push subscription' });
    }
};

export const removePushSubscription = async (req, res) => {
    try {
        const { endpoint } = req.body;
        if (typeof endpoint !== 'string' || !endpoint) {
            return res.status(400).json({ message: 'Push endpoint is required' });
        }
        await prisma.pushSubscription.deleteMany({ where: { endpoint, userId: req.user.id } });
        res.json({ message: 'Device notifications disabled' });
    } catch (error) {
        console.error('removePushSubscription error:', error);
        res.status(500).json({ message: 'Unable to remove push subscription' });
    }
};

export const notifyNoticeAudience = async (notice, creatorId, type) => {
    try {
        const [users, creator] = await Promise.all([
            prisma.user.findMany({
                where: {
                    isVerified: true,
                    OR: [
                        { role: 'admin' },
                        { role: 'student', isEnabled: true },
                        { role: 'teacher', status: 'accepted', isEnabled: true },
                    ],
                },
                select: { id: true, role: true, dept: true, session: true, section: true },
            }),
            prisma.user.findUnique({ where: { id: creatorId }, select: { avatar: true } }),
        ]);
        const recipientIds = users
            .filter((user) => user.id !== creatorId && canReceiveNotice(notice, user))
            .map((user) => user.id);
        if (recipientIds.length === 0) {
            return { inAppCreated: 0, pushSent: 0, pushFailed: 0 };
        }

        const stored = await prisma.notification.createMany({
            data: recipientIds.map((userId) => ({
                userId,
                fromUserId: creatorId,
                noticeId: notice.id,
                type,
                text: notice.text,
                avatar: creator?.avatar || null,
            })),
        });
        sendRealtimeToUsers(recipientIds, {
            event: type === 'new-notice' ? 'notice.published' : 'notice.updated',
            notice: {
                id: notice.id,
                category: notice.category,
                text: notice.text.slice(0, 180),
                url: getNotificationLink(notice.id),
            },
        });

        let pushResult = { sent: 0, failed: 0 };
        try {
            pushResult = await sendPushToUsers(recipientIds, {
                title: getNotificationTitle(type),
                body: notice.text.slice(0, 180),
                url: getNotificationLink(notice.id),
                icon: '/Display/noticesphere.png',
                tag: `notice-${notice.id}`,
            });
        } catch (error) {
            console.error('Notice push delivery failed:', error);
            pushResult.failed = recipientIds.length;
        }
        return {
            inAppCreated: stored.count,
            pushSent: pushResult.sent,
            pushFailed: pushResult.failed,
            pushConfigured: pushResult.configured ?? Boolean(getPushConfiguration()),
        };
    } catch (error) {
        console.error(`Notice notification delivery failed (${type}):`, error);
        return { inAppCreated: 0, pushSent: 0, pushFailed: 0, failed: true };
    }
};

export const createNotification = async ({
    userId,
    fromUserId,
    noticeId,
    type,
    text = '',
    avatar = null,
}) => {
    try {
        if (!userId || !type) return null;
        const notification = await prisma.notification.create({
            data: {
                userId,
                fromUserId,
                noticeId: noticeId || null,
                type,
                text,
                avatar,
            },
        });
        sendRealtimeToUser(userId, {
            event: 'notification.created',
            notification: {
                id: notification.id,
                type: notification.type,
                noticeId: notification.noticeId,
                fromUserId: notification.fromUserId,
                text: notification.text,
                isRead: false,
                link: getNotificationLink(notification.noticeId),
            },
        });
        await sendNotificationPush(userId, notification);
        return notification;
    } catch (error) {
        console.error('createNotification error:', error);
        return null;
    }
};
