import mongoose from 'mongoose';
import { MobileDeviceModel, IMobileDevice, IMobileDevicePermissions } from '../../models/MobileDevice.js';
import { AuthService } from '../auth/auth.service.js';
import { AuthenticationError, NotFoundError, BusinessRuleError } from '@hotel-pos/utils';
import { UserSessionModel } from '../../models/UserSession.js';

export interface MobileDeviceInfo {
  deviceId: string;
  deviceName: string;
  platform?: 'android' | 'ios';
  appVersion?: string;
  batteryLevel?: number;
  isCharging?: boolean;
}

export class MobileService {
  /**
   * Mobile App Login with Device Handshake
   */
  public static async loginWithDevice(
    identifier: string,
    passwordPlain: string,
    requestedOutletId?: string,
    deviceInfo?: MobileDeviceInfo,
    ipAddress?: string,
    userAgent?: string
  ) {
    if (!deviceInfo?.deviceId) {
      throw new BusinessRuleError('Device ID is required for mobile authentication');
    }

    // 1. Check if device is blocked
    const existingDevice = await MobileDeviceModel.findOne({ deviceId: deviceInfo.deviceId });
    if (existingDevice && existingDevice.status === 'BLOCKED') {
      throw new AuthenticationError(
        `This device has been BLOCKED by Administrator. Reason: ${existingDevice.blockedReason || 'Security restriction'}`
      );
    }

    // 2. Perform standard authentication
    const authResult = await AuthService.login(
      identifier,
      passwordPlain,
      requestedOutletId,
      userAgent,
      ipAddress
    );

    const user: any = authResult.user;
    const effectiveOutletId = requestedOutletId || user.outletId;

    // 3. Register or update Mobile Device record
    const updatedDevice = await MobileDeviceModel.findOneAndUpdate(
      { deviceId: deviceInfo.deviceId },
      {
        deviceId: deviceInfo.deviceId,
        deviceName: deviceInfo.deviceName || 'Mobile Phone',
        platform: deviceInfo.platform || 'android',
        appVersion: deviceInfo.appVersion || '1.0.0',
        businessId: user.businessId,
        outletId: effectiveOutletId,
        userId: user.id || user._id,
        userName: user.name,
        userRole: user.role,
        userPhone: user.phone || '',
        ipAddress: ipAddress || '',
        status: 'ACTIVE',
        currentScreen: 'Dashboard',
        lastActiveAt: new Date(),
        batteryLevel: deviceInfo.batteryLevel,
        isCharging: deviceInfo.isCharging || false,
      },
      { upsert: true, new: true }
    );

    return {
      ...authResult,
      device: {
        deviceId: updatedDevice.deviceId,
        deviceName: updatedDevice.deviceName,
        platform: updatedDevice.platform,
        status: updatedDevice.status,
        permissions: updatedDevice.permissions,
      },
    };
  }

  /**
   * Heartbeat ping from mobile device
   */
  public static async heartbeat(
    deviceId: string,
    currentScreen?: string,
    batteryLevel?: number,
    isCharging?: boolean
  ) {
    if (!deviceId) {
      return { forceLogout: true, blocked: false, message: 'Device ID required' };
    }

    const device = await MobileDeviceModel.findOne({ deviceId });
    if (!device) {
      return { forceLogout: true, blocked: false, message: 'Device not registered. Please log in again.' };
    }

    if (device.status === 'BLOCKED') {
      return {
        forceLogout: true,
        blocked: true,
        message: device.blockedReason || 'Device has been blocked by Administrator',
      };
    }

    if (device.status === 'REVOKED') {
      return {
        forceLogout: true,
        blocked: false,
        message: 'Session was terminated remotely by Administrator',
      };
    }

    // Update active telemetry
    device.lastActiveAt = new Date();
    if (currentScreen) device.currentScreen = currentScreen;
    if (batteryLevel !== undefined) device.batteryLevel = batteryLevel;
    if (isCharging !== undefined) device.isCharging = isCharging;
    if (device.status === 'INACTIVE') device.status = 'ACTIVE';

    await device.save();

    return {
      success: true,
      forceLogout: false,
      blocked: false,
      status: device.status,
      permissions: device.permissions,
      serverTime: new Date().toISOString(),
    };
  }

  /**
   * Mobile app logout
   */
  public static async logoutDevice(deviceId: string) {
    if (!deviceId) return;
    await MobileDeviceModel.findOneAndUpdate(
      { deviceId },
      {
        status: 'INACTIVE',
        currentScreen: 'Logged Out',
        lastActiveAt: new Date(),
      }
    );
  }

  /**
   * Admin: Get all registered devices with live status
   */
  public static async getDevices(
    businessId: string,
    outletId?: string
  ): Promise<{
    devices: any[];
    stats: {
      total: number;
      online: number;
      idle: number;
      blocked: number;
      offline: number;
    };
  }> {
    const query: any = {};
    if (businessId) {
      query.businessId = new mongoose.Types.ObjectId(businessId);
    }
    if (outletId && outletId !== 'ALL') {
      query.outletId = new mongoose.Types.ObjectId(outletId);
    }

    const devices = await MobileDeviceModel.find(query).sort({ lastActiveAt: -1 }).lean();

    const now = Date.now();
    let onlineCount = 0;
    let idleCount = 0;
    let blockedCount = 0;
    let offlineCount = 0;

    const enriched = devices.map((d) => {
      const diffMs = now - new Date(d.lastActiveAt).getTime();
      let liveStatus: 'ONLINE' | 'IDLE' | 'OFFLINE' | 'BLOCKED' | 'REVOKED' = 'OFFLINE';

      if (d.status === 'BLOCKED') {
        liveStatus = 'BLOCKED';
        blockedCount++;
      } else if (d.status === 'REVOKED') {
        liveStatus = 'REVOKED';
        offlineCount++;
      } else if (diffMs <= 120000) {
        // Active in last 2 minutes
        liveStatus = 'ONLINE';
        onlineCount++;
      } else if (diffMs <= 600000) {
        // Active in last 10 minutes
        liveStatus = 'IDLE';
        idleCount++;
      } else {
        liveStatus = 'OFFLINE';
        offlineCount++;
      }

      return {
        ...d,
        liveStatus,
        lastActiveAgoSeconds: Math.round(diffMs / 1000),
      };
    });

    return {
      devices: enriched,
      stats: {
        total: devices.length,
        online: onlineCount,
        idle: idleCount,
        blocked: blockedCount,
        offline: offlineCount,
      },
    };
  }

  /**
   * Admin: Remote Force Logout
   */
  public static async forceLogoutDevice(deviceId: string) {
    const device = await MobileDeviceModel.findOne({ deviceId });
    if (!device) {
      throw new NotFoundError('Mobile device not found');
    }

    device.status = 'REVOKED';
    device.currentScreen = 'Remotely Logged Out by Admin';
    await device.save();

    // Revoke UserSession in background if user is assigned
    if (device.userId) {
      await UserSessionModel.updateMany(
        { userId: device.userId, isRevoked: false },
        { isRevoked: true }
      ).catch(() => {});
    }

    return { success: true, message: `Device ${device.deviceName} session terminated successfully`, device };
  }

  /**
   * Admin: Block Device ID
   */
  public static async blockDevice(deviceId: string, reason?: string) {
    const device = await MobileDeviceModel.findOne({ deviceId });
    if (!device) {
      throw new NotFoundError('Mobile device not found');
    }

    device.status = 'BLOCKED';
    device.blockedReason = reason || 'Access restricted by Administrator';
    device.currentScreen = 'DEVICE_BLOCKED';
    await device.save();

    return { success: true, message: `Device ${device.deviceName} has been BLOCKED`, device };
  }

  /**
   * Admin: Unblock Device ID
   */
  public static async unblockDevice(deviceId: string) {
    const device = await MobileDeviceModel.findOne({ deviceId });
    if (!device) {
      throw new NotFoundError('Mobile device not found');
    }

    device.status = 'INACTIVE';
    device.blockedReason = undefined;
    device.currentScreen = 'Ready to log in';
    await device.save();

    return { success: true, message: `Device ${device.deviceName} has been unblocked`, device };
  }

  /**
   * Admin: Update Device Permissions
   */
  public static async updatePermissions(deviceId: string, permissions: Partial<IMobileDevicePermissions>) {
    const device = await MobileDeviceModel.findOne({ deviceId });
    if (!device) {
      throw new NotFoundError('Mobile device not found');
    }

    device.permissions = {
      ...device.permissions,
      ...permissions,
    };
    await device.save();

    return { success: true, message: 'Device permissions updated', device };
  }

  /**
   * Admin: Delete/Deregister Device
   */
  public static async deleteDevice(deviceId: string) {
    const result = await MobileDeviceModel.deleteOne({ deviceId });
    if (result.deletedCount === 0) {
      throw new NotFoundError('Mobile device not found');
    }
    return { success: true, message: 'Device deregistered successfully' };
  }
}
