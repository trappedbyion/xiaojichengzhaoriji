import { reminderAgentManager } from '@kit.BackgroundTasksKit';
import { notificationManager } from '@kit.NotificationKit';
import { vibrator } from '@kit.SensorServiceKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { common } from '@kit.AbilityKit';

/**
 * 原生桥接：网页版通过 window.NativeBridge 调用以下方法。
 * 注意：Reminder Agent（代理提醒）字段名随 SDK 版本略有差异，
 * 若编译报错请对照你 DevEco 里 @kit.BackgroundTasksKit 的类型定义微调。
 */
export class NativeBridge {
  private context?: common.UIAbilityContext;

  setContext(context: common.UIAbilityContext): void {
    this.context = context;
  }

  // 申请通知权限（网页加载后调用一次）
  requestNotificationPermission(): void {
    if (!this.context) return;
    notificationManager.requestEnableNotification(this.context).then(() => {
      console.info('[CoinPlanner] notification enabled');
    }).catch((err: BusinessError) => {
      console.error('[CoinPlanner] request notification failed: ' + JSON.stringify(err));
    });
  }

  // 发布「每天固定时间」的代理提醒：到点弹通知 + 铃声 + 振动，无需前台服务
  scheduleDailyReminder(id: number, hour: number, minute: number, title: string, content: string): void {
    // 先取消同 id 旧提醒，再发布新提醒（避免重复）
    reminderAgentManager.cancelReminder(id).catch(() => {});
    const reminder: reminderAgentManager.ReminderRequestCalendar = {
      reminderType: reminderAgentManager.ReminderType.REMINDER_TYPE_CALENDAR,
      dateTime: {
        year: 2000, month: 1, day: 1, hour: hour, minute: minute, second: 0
      },
      repeatMonths: [],              // 空 = 每年重复
      repeatDays: [0, 1, 2, 3, 4, 5, 6], // 每周每天重复（0=周一 … 6=周日，按 SDK 实际定义核对）
      title: title,
      content: content,
      notificationId: id,
      slotType: notificationManager.SlotType.SOCIAL_COMMUNICATION,
      snoozeTimes: 0,
      timeInterval: 0,
      actionButton: []
    };
    reminderAgentManager.publishReminder(reminder).then((reminderId: number) => {
      console.info('[CoinPlanner] reminder published: ' + reminderId);
    }).catch((err: BusinessError) => {
      console.error('[CoinPlanner] publish reminder failed: ' + JSON.stringify(err));
    });
  }

  cancelReminder(id: number): void {
    reminderAgentManager.cancelReminder(id).catch(() => {});
  }

  // 振动（执行满 1 小时到点提醒用）
  vibrate(milliseconds: number): void {
    try {
      vibrator.startVibration({ type: 'time', duration: milliseconds }).catch(() => {});
    } catch (e) {}
  }
}
