import prisma from '../Config/prismaClient.js';
import cloudinary from '../Config/cloudinaryConfig.js';
import fs from 'fs';
import slugify from 'slugify';
import { canReceiveNotice, getNoticeAudienceWhere } from '../utils/noticeAudience.js';
import { notifyNoticeAudience } from './notificationControllers.js';

const getCloudinaryPublicId = (url) => {
    if (!url) return null;
    const match = url.match(/\/upload\/(?:v\d+\/)?(.+)$/);
    if (!match) return null;
    return match[1].replace(/\.[^.]+$/, "");
};

const removeUploadedFile = (file) => {
    if (file?.path) {
        fs.unlink(file.path, () => {});
    }
};

// Get dropdown options and existing categories
export const getNoticeOptions = async (req, res) => {
    try {
        const sessionOptionsRaw = await prisma.user.findMany({
            where: { role: 'student', session: { not: null } },
            distinct: ['session'],
            select: { session: true },
        });
        const departmentOptionsRaw = await prisma.user.findMany({
            where: { role: { in: ['student', 'teacher'] }, dept: { not: null } },
            distinct: ['dept'],
            select: { dept: true },
        });
        const sectionOptionsRaw = await prisma.user.findMany({
            where: { role: 'student', section: { not: null } },
            distinct: ['section'],
            select: { section: true },
        });
        const categoryOptionsRaw = await prisma.notice.findMany({
            distinct: ['category'],
            select: { category: true },
        });

        return res.json({
            sessions: sessionOptionsRaw.map(s => s.session),
            departments: departmentOptionsRaw.map(d => d.dept),
            sections: sectionOptionsRaw.map(sec => sec.section),
            categories: categoryOptionsRaw.map(c => c.category),
        });
    } catch (err) {
        console.error('Error fetching notice options:', err);
        return res.status(500).json({ message: 'Server error fetching options' });
    }
};

// Create Notice
export const createNotice = async (req, res) => {
    try {
        const { text, category, target, session, department, section } = req.body;
        if (typeof text !== 'string' || !text.trim()) {
            removeUploadedFile(req.file);
            return res.status(400).json({ message: 'Notice text is required' });
        }
        if (typeof category !== 'string' || !category.trim()) {
            removeUploadedFile(req.file);
            return res.status(400).json({ message: 'Category is required' });
        }
        if (!['all', 'students', 'teachers'].includes(target)) {
            removeUploadedFile(req.file);
            return res.status(400).json({ message: 'Invalid notice target' });
        }

        const user = await prisma.user.findUnique({ where: { id: req.user.id } });
        if (!user) return res.status(401).json({ message: 'Unauthorized: User not found' });

        if (
            user.role !== 'admin' &&
            !(user.role === 'teacher' && user.status === 'accepted' && user.isEnabled)
        ) {
            return res.status(403).json({ message: 'Forbidden: You cannot post a notice' });
        }

        let imageUrl = null;
        const folderName = `NoticeSphere/Notices/${slugify(text.substring(0, 20), { lower: true, strict: true })}`;

        if (req.file) {
            const result = await cloudinary.uploader.upload(req.file.path, { folder: folderName });
            imageUrl = result.secure_url;
            removeUploadedFile(req.file);
        }

        const notice = await prisma.notice.create({
            data: {
                text: text.trim(),
                category: category.trim(),
                target,
                session: target === 'students' && session && session !== 'all' ? session : null,
                department: department && department !== 'all' ? department : 'all',
                section: target === 'students' && section && section !== 'all' ? section : null,
                image: imageUrl,
                createdBy: req.user.id,
            },
        });

        const notificationDelivery = await notifyNoticeAudience(notice, req.user.id, 'new-notice');
        res.status(201).json({ message: 'Notice created successfully', notice, notificationDelivery });
    } catch (err) {
        console.error('Error creating notice:', err);
        removeUploadedFile(req.file);
        res.status(500).json({ message: 'Server error creating notice' });
    }
};

// Get All Notices
export const getAllNotices = async (req, res) => {
    try {
        const user = await prisma.user.findUnique({ where: { id: req.user.id } });
        if (!user) return res.status(401).json({ message: 'Unauthorized: User not found' });

        let notices;

        const globalTeacherNotice = { target: 'teachers', department: 'all' };
        const globalStudentNotice = { target: 'students', department: 'all' };
        const globalAllNotice = [{ target: 'all', department: 'all' }, { target: 'all', department: user.dept }];

        if (user.role === 'admin') {
            notices = await prisma.notice.findMany({
                orderBy: { createdAt: 'desc' },
                include: { createdByUser: true },
            });
        } else if (user.role === 'teacher') {
            notices = await prisma.notice.findMany({
                where: {
                    OR: [
                        ...globalAllNotice,
                        { AND: [{ target: 'teachers' }, { department: user.dept }] },
                        globalTeacherNotice,
                        { AND: [{ target: 'students' }, { createdBy: user.id }] }
                    ],
                },
                orderBy: { createdAt: 'desc' },
                include: { createdByUser: true },
            });
        } else if (user.role === 'student') {
            notices = await prisma.notice.findMany({
                where: {
                    OR: [
                        ...globalAllNotice,
                        { AND: [{ target: 'students' }, { session: user.session }] },
                        { AND: [{ target: 'students' }, { session: null }] },
                        { AND: [{ target: 'students' }, { department: user.dept }] },
                        globalStudentNotice,
                        { AND: [{ target: 'students' }, { section: user.section }] },
                        { AND: [{ target: 'students' }, { section: null }] }
                    ],
                },
                orderBy: { createdAt: 'desc' },
                include: { createdByUser: true },
            });
        } else {
            notices = [];
        }

        res.json(notices.filter((notice) => canReceiveNotice(notice, user)));
    } catch (err) {
        console.error('Error fetching notices:', err);
        res.status(500).json({ message: 'Server error fetching notices' });
    }
};

// Get All Notices by Category
export const getAllNoticesByCategory = async (req, res) => {
    try {
        const user = await prisma.user.findUnique({ where: { id: req.user.id } });
        if (!user) return res.status(401).json({ message: 'Unauthorized: User not found' });

        const { category } = req.query;
        if (!category) return res.status(400).json({ message: 'Category is required' });

        let notices;

        const globalTeacherNotice = { target: 'teachers', department: 'all' };
        const globalStudentNotice = { target: 'students', department: 'all' };
        const globalAllNotice = [{ target: 'all', department: 'all' }, { target: 'all', department: user.dept }];

        if (user.role === 'admin') {
            notices = await prisma.notice.findMany({
                where: { category },
                orderBy: { createdAt: 'desc' },
                include: { createdByUser: true },
            });
        } else if (user.role === 'teacher') {
            notices = await prisma.notice.findMany({
                where: {
                    category,
                    OR: [
                        ...globalAllNotice,
                        { AND: [{ target: 'teachers' }, { department: user.dept }] },
                        globalTeacherNotice,
                        { AND: [{ target: 'students' }, { createdBy: user.id }] }
                    ],
                },
                orderBy: { createdAt: 'desc' },
                include: { createdByUser: true },
            });
        } else if (user.role === 'student') {
            notices = await prisma.notice.findMany({
                where: {
                    category,
                    OR: [
                        ...globalAllNotice,
                        { AND: [{ target: 'students' }, { session: user.session }] },
                        { AND: [{ target: 'students' }, { session: null }] },
                        { AND: [{ target: 'students' }, { department: user.dept }] },
                        globalStudentNotice,
                        { AND: [{ target: 'students' }, { section: user.section }] },
                        { AND: [{ target: 'students' }, { section: null }] }
                    ],
                },
                orderBy: { createdAt: 'desc' },
                include: { createdByUser: true },
            });
        } else {
            notices = [];
        }

        res.json(notices.filter((notice) => canReceiveNotice(notice, user)));
    } catch (err) {
        console.error('Error fetching notices by category:', err);
        res.status(500).json({ message: 'Server error fetching notices by category' });
    }
};

// Get All Notices Posted by Specific User
export const getNoticesByUser = async (req, res) => {
    try {
        const { userId } = req.params;
        const requester = await prisma.user.findUnique({ where: { id: req.user.id }, select: { id: true, role: true } });
        if (!requester) return res.status(401).json({ message: 'Unauthorized: User not found' });
        if (requester.role !== 'admin' && requester.id !== userId) {
            return res.status(403).json({ message: 'Forbidden: You can only view your own notices' });
        }

        const userExists = await prisma.user.findUnique({ where: { id: userId } });
        if (!userExists) return res.status(404).json({ message: 'User not found' });

        const notices = await prisma.notice.findMany({
            where: { createdBy: userId },
            orderBy: { createdAt: 'desc' },
            include: { createdByUser: true },
        });

        res.json(notices);
    } catch (err) {
        console.error('Error fetching user notices:', err);
        res.status(500).json({ message: 'Server error fetching notices' });
    }
};

// Get all notices created by teachers (Admin only)
export const getAllTeacherNotices = async (req, res) => {
    try {
        const user = await prisma.user.findUnique({ where: { id: req.user.id } });
        if (!user) return res.status(401).json({ message: 'Unauthorized: User not found' });

        if (user.role !== 'admin') {
            return res.status(403).json({ message: 'Forbidden: Only admins can access teacher notices' });
        }

        const teachers = await prisma.user.findMany({
            where: { role: 'teacher' },
            select: { id: true },
        });
        const teacherIds = teachers.map(t => t.id);

        const teacherNotices = await prisma.notice.findMany({
            where: {
                createdBy: { in: teacherIds }
            },
            orderBy: { createdAt: 'desc' },
            include: { createdByUser: true }
        });

        res.json(teacherNotices);
    } catch (err) {
        console.error('Error fetching teacher notices:', err);
        res.status(500).json({ message: 'Server error fetching teacher notices' });
    }
};

// Get a single notice by ID
export const getNoticeById = async (req, res) => {
    try {
        const { id } = req.params;
        const user = await prisma.user.findUnique({ where: { id: req.user.id } });
        if (!user) return res.status(401).json({ message: 'Unauthorized: User not found' });

        const notice = await prisma.notice.findFirst({
            where: { AND: [{ id }, getNoticeAudienceWhere(user)] },
            include: { createdByUser: true },
        });

        if (!notice) return res.status(404).json({ message: 'Notice not found' });

        res.json(notice);
    } catch (err) {
        console.error('Error fetching notice by ID:', err);
        res.status(500).json({ message: 'Server error fetching notice' });
    }
};

// Update Notice
export const updateNotice = async (req, res) => {
    try {
        const { id } = req.params;
        const { text, category, target, session, department, section, removeImage } = req.body;
        if (typeof text !== 'string' || !text.trim()) {
            removeUploadedFile(req.file);
            return res.status(400).json({ message: 'Notice text is required' });
        }
        if (typeof category !== 'string' || !category.trim()) {
            removeUploadedFile(req.file);
            return res.status(400).json({ message: 'Category is required' });
        }
        if (!['all', 'students', 'teachers'].includes(target)) {
            removeUploadedFile(req.file);
            return res.status(400).json({ message: 'Invalid notice target' });
        }

        const notice = await prisma.notice.findUnique({ where: { id } });
        if (!notice) return res.status(404).json({ message: 'Notice not found' });

        const user = await prisma.user.findUnique({ where: { id: req.user.id } });
        if (!user) return res.status(401).json({ message: 'Unauthorized: User not found' });
        if (user.role !== 'admin' && notice.createdBy !== user.id) {
            return res.status(403).json({ message: 'Forbidden: You cannot update this notice' });
        }
        if (user.role === 'teacher' && (user.status !== 'accepted' || !user.isEnabled)) {
            return res.status(403).json({ message: 'Forbidden: Your teacher account cannot update notices' });
        }

        let imageUrl = null;
        if (req.file) {
            const folderName = `NoticeSphere/Notices/${slugify(text.substring(0, 20), { lower: true, strict: true })}`;
            const result = await cloudinary.uploader.upload(req.file.path, { folder: folderName });
            imageUrl = result.secure_url;
            removeUploadedFile(req.file);
        }

        const updatedNotice = await prisma.notice.update({
            where: { id },
            data: {
                text: text.trim(),
                category: category.trim(),
                target,
                session: target === 'students' && session && session !== 'all' ? session : null,
                department: department && department !== 'all' ? department : 'all',
                section: target === 'students' && section && section !== 'all' ? section : null,
                ...(imageUrl && { image: imageUrl }),
                ...(removeImage === 'true' && { image: null }),
            },
        });

        if ((imageUrl || removeImage === 'true') && notice.image) {
            const publicId = getCloudinaryPublicId(notice.image);
            if (publicId) await cloudinary.uploader.destroy(publicId);
        }

        const notificationDelivery = await notifyNoticeAudience(updatedNotice, req.user.id, 'updated-notice');
        res.json({ message: 'Notice updated successfully', notice: updatedNotice, notificationDelivery });
    } catch (err) {
        console.error('Error updating notice:', err);
        removeUploadedFile(req.file);
        res.status(500).json({ message: 'Server error updating notice' });
    }
};

// Delete Notice
export const deleteNotice = async (req, res) => {
    try {
        const { id } = req.params;

        const notice = await prisma.notice.findUnique({ where: { id } });
        if (!notice) return res.status(404).json({ message: 'Notice not found' });

        const user = await prisma.user.findUnique({ where: { id: req.user.id } });
        if (!user) return res.status(401).json({ message: 'Unauthorized: User not found' });
        if (user.role !== 'admin' && notice.createdBy !== user.id) {
            return res.status(403).json({ message: 'Forbidden: You cannot delete this notice' });
        }

        if (notice.image) {
            const publicId = getCloudinaryPublicId(notice.image);
            if (publicId) await cloudinary.uploader.destroy(publicId);
        }

        await prisma.noticeLike.deleteMany({ where: { noticeId: id } });

        await prisma.noticeShare.deleteMany({ where: { noticeId: id } });

        const comments = await prisma.noticeComment.findMany({ where: { noticeId: id } });
        for (const comment of comments) {
            await prisma.noticeCommentReply.deleteMany({ where: { commentId: comment.id } });
        }

        // Delete related comments
        await prisma.noticeComment.deleteMany({ where: { noticeId: id } });

        // Delete related notifications
        await prisma.notification.deleteMany({ where: { noticeId: id } });

        // Finally, delete the notice
        await prisma.notice.delete({ where: { id } });

        res.json({ message: 'Notice deleted successfully' });
    } catch (err) {
        console.error('Error deleting notice:', err);
        res.status(500).json({ message: 'Server error deleting notice' });
    }
};

// Get Total Number of Notices
export const getTotalNotices = async (req, res) => {
    try {
        const totalNotices = await prisma.notice.count();
        res.status(200).json({ totalNotices });
    } catch (err) {
        console.error('Error fetching total notices:', err);
        res.status(500).json({ message: 'Server error fetching total notices' });
    }
};
