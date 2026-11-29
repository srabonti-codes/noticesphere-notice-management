import express from 'express';
import {
    getUserNotifications,
    markNotificationAsRead,
    getPushStatus,
    savePushSubscription,
    removePushSubscription,
} from '../Controllers/notificationControllers.js';
import { verifyTokenMiddleware } from '../Middlewares/authMiddleware.js';

const router = express.Router();

router.get('/notifications', verifyTokenMiddleware, getUserNotifications);
router.patch('/notifications/:notificationId/read', verifyTokenMiddleware, markNotificationAsRead);
router.get('/push/config', verifyTokenMiddleware, getPushStatus);
router.post('/push/subscription', verifyTokenMiddleware, savePushSubscription);
router.delete('/push/subscription', verifyTokenMiddleware, removePushSubscription);

export default router;
