import React from 'react';
import {
  Bell,
  Check,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { UserNotification } from '../types';

interface NotificationsViewProps {
  notifications: UserNotification[];
  onMarkRead: (id: string) => Promise<void>;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  notifications,
  onMarkRead,
}) => {
  return (
    <div className="space-y-6 max-w-4xl">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold text-slate-900">Notifications</h1>
        <p className="text-sm text-slate-600">
          Updates from the Notification Agent for possible AI matches, claim reviews, and item
          recoveries.
        </p>
      </div>

      {notifications.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <Bell className="w-7 h-7 text-slate-400 mx-auto" aria-hidden="true" />
          <p className="text-base font-semibold text-slate-900">You are all caught up</p>
          <p className="text-sm text-slate-600">
            Notifications appear here when matches are saved or administrators update your claims.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
          {notifications.map((notif) => (
            <div
              key={notif.id}
              className={`p-5 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 ${
                notif.read ? 'bg-white' : 'bg-blue-50/40'
              }`}
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="mt-0.5 shrink-0">
                  {notif.type === 'item_recovered' || notif.type === 'claim_verified' ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600" aria-hidden="true" />
                  ) : notif.type === 'match_found' ? (
                    <Sparkles className="w-5 h-5 text-blue-600" aria-hidden="true" />
                  ) : (
                    <Bell className="w-5 h-5 text-slate-600" aria-hidden="true" />
                  )}
                </div>
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono tabular-nums">
                      {new Date(notif.createdAtMs).toISOString().slice(0, 10)}
                    </span>
                    {!notif.read && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-blue-700">Unread</span>
                      </>
                    )}
                    {notif.isDemo && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-slate-700">Sample Demo</span>
                      </>
                    )}
                  </div>
                  <h2 className="text-sm font-semibold text-slate-900">{notif.title}</h2>
                  <p className="text-xs text-slate-600 leading-relaxed">{notif.message}</p>
                </div>
              </div>

              {!notif.read && (
                <button
                  type="button"
                  onClick={() => onMarkRead(notif.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  Mark Read
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
