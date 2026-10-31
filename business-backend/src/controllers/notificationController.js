const NotificationModel = require('../models/NotificationModel');
const TenantContext = require('../utils/tenantContext');

class NotificationController {

  async getFCMConfig(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const serverKey = await NotificationModel.getFCMConfig(tenantUuid);
      return res.json({ success: true, data: { configured: !!serverKey } });
    } catch (e) { return TenantContext.sendError(res, e, 'FCM কনফিগ লোড করতে ব্যর্থ'); }
  }

  async saveFCMConfig(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const data = await NotificationModel.saveFCMConfig(tenantUuid, { serverKey: req.body.server_key });
      return res.json({ success: true, data, message: 'FCM কনফিগারেশন সংরক্ষিত হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'FCM কনফিগ সংরক্ষণ করতে ব্যর্থ'); }
  }

  async registerDevice(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const userUuid = req.user?.id || req.body.user_uuid;
      const data = await NotificationModel.registerDeviceToken(tenantUuid, userUuid, {
        fcmToken:  req.body.fcm_token,
        platform:  req.body.platform,
      });
      return res.status(201).json({ success: true, data, message: 'ডিভাইস নিবন্ধিত হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'ডিভাইস নিবন্ধন করতে ব্যর্থ'); }
  }

  async unregisterDevice(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      await NotificationModel.unregisterDeviceToken(tenantUuid, req.body.fcm_token);
      return res.json({ success: true, message: 'ডিভাইস নিবন্ধন বাতিল হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'ডিভাইস নিবন্ধন বাতিল করতে ব্যর্থ'); }
  }

  async listNotifications(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req, { requireWrite: false });
      const userUuid = req.user?.id;
      const isRead = req.query.is_read !== undefined ? req.query.is_read === 'true' : undefined;
      const data = await NotificationModel.listNotifications(tenantUuid, userUuid, {
        isRead,
        limit: Number(req.query.limit) || 50,
        offset: Number(req.query.offset) || 0,
      });
      const unreadCount = await NotificationModel.getUnreadCount(tenantUuid, userUuid);
      return res.json({ success: true, data, unread_count: unreadCount });
    } catch (e) { return TenantContext.sendError(res, e, 'নোটিফিকেশন লোড করতে ব্যর্থ'); }
  }

  async markAsRead(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      await NotificationModel.markAsRead(tenantUuid, req.params.notificationUuid, req.user?.id);
      return res.json({ success: true, message: 'পড়া হয়েছে হিসেবে চিহ্নিত হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'নোটিফিকেশন আপডেট করতে ব্যর্থ'); }
  }

  async markAllAsRead(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const count = await NotificationModel.markAllAsRead(tenantUuid, req.user?.id);
      return res.json({ success: true, message: `${count}টি নোটিফিকেশন পড়া হয়েছে হিসেবে চিহ্নিত হয়েছে`, count });
    } catch (e) { return TenantContext.sendError(res, e, 'নোটিফিকেশন আপডেট করতে ব্যর্থ'); }
  }

  async sendNotification(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const result = await NotificationModel.sendNotification(tenantUuid, {
        userUuid: req.body.user_uuid || null,
        title:    req.body.title,
        body:     req.body.body,
        type:     req.body.type || 'general',
        data:     req.body.data || {},
      });
      return res.status(201).json({ success: true, data: result, message: 'নোটিফিকেশন পাঠানো হয়েছে' });
    } catch (e) { return TenantContext.sendError(res, e, 'নোটিফিকেশন পাঠাতে ব্যর্থ'); }
  }
}

module.exports = new NotificationController();
