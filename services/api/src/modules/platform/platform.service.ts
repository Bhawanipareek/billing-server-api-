import { PlatformSettingsModel } from '../../models/PlatformSettings.js';

export class PlatformService {
  public static async getBranding() {
    let settings = await PlatformSettingsModel.findOne();
    if (!settings) {
      settings = await PlatformSettingsModel.create({
        platformName: 'Pinakin OS',
        platformSubtitle: 'Hotel & Restaurant Management System',
        tagline: 'Manage Today • Serve Better Tomorrow',
        logoUrl: 'https://res.cloudinary.com/kxjabxoj/image/upload/v1798650998/billing_server/branding/billingserver-logo.png',
      });
    }
    return {
      platformName: settings.platformName,
      platformSubtitle: settings.platformSubtitle,
      tagline: settings.tagline,
      logoUrl: settings.logoUrl,
      supportEmail: settings.supportEmail,
      supportPhone: settings.supportPhone,
      landingNotice: settings.landingNotice || {
        enabled: true,
        text: '🎉 Special Launch Offer: Flat 20% OFF on Annual Multi-Outlet Enterprise Plans! Request Account today or contact support.',
        badge: 'IMPORTANT NOTICE',
        type: 'INFO',
      },
      updatedAt: settings.updatedAt,
    };
  }

  public static async updateBranding(
    userId: string,
    data: {
      platformName?: string;
      platformSubtitle?: string;
      tagline?: string;
      logoUrl?: string;
      supportEmail?: string;
      supportPhone?: string;
      landingNotice?: {
        enabled: boolean;
        text: string;
        badge?: string;
        type?: string;
      };
    }
  ) {
    let settings = await PlatformSettingsModel.findOne();
    if (!settings) {
      settings = new PlatformSettingsModel({
        platformName: 'Pinakin OS',
        platformSubtitle: 'Hotel & Restaurant Management System',
        tagline: 'Manage Today • Serve Better Tomorrow',
        logoUrl: 'https://res.cloudinary.com/kxjabxoj/image/upload/v1798650998/billing_server/branding/billingserver-logo.png',
      });
    }

    if (data.platformName !== undefined) settings.platformName = data.platformName.trim();
    if (data.platformSubtitle !== undefined) settings.platformSubtitle = data.platformSubtitle.trim();
    if (data.tagline !== undefined) settings.tagline = data.tagline.trim();
    if (data.logoUrl !== undefined) settings.logoUrl = data.logoUrl.trim();
    if (data.supportEmail !== undefined) settings.supportEmail = data.supportEmail.trim();
    if (data.supportPhone !== undefined) settings.supportPhone = data.supportPhone.trim();
    if (data.landingNotice !== undefined) settings.landingNotice = data.landingNotice;
    if (userId) settings.updatedBy = userId as any;

    await settings.save();
    return settings;
  }
}
