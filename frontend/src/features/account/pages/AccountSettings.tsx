import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Avatar } from '../../../shared/ui/Avatar';
import { Badge } from '../../../shared/ui/Badge';
import { Button } from '../../../shared/ui/Button';
import { CardHeader } from '../../../shared/ui/CardHeader';
import { Field } from '../../../shared/ui/Field';
import { Icon } from '../../../shared/ui/Icon';
import { LinkButton } from '../../../shared/ui/LinkButton';
import { PageHeader } from '../../../shared/ui/PageHeader';
import { useStore } from '../../../app/state/StoreProvider';
import { roleLabels, useSession } from '../../auth/session';
import { backendPost, cloudMode } from '../../../shared/api/client';
import { BrowserNotifications } from '../components/BrowserNotifications';
import { NotificationPreferences } from '../components/NotificationPreferences';
import '../../../shared/styles/portal.css';
import '../styles/settings.css';

type Health = {
  ai: { configured: boolean; provider: string };
  whatsapp: { configured: boolean; template: string };
};

type TabId = 'notifications' | 'account' | 'data' | 'connections';

const TABS: { id: TabId; icon: string; label: string; hint: string; staffOnly?: boolean }[] = [
  {
    id: 'notifications',
    icon: 'Bell',
    label: 'Notifications',
    hint: 'What reaches you, and where',
  },
  { id: 'account', icon: 'UserRound', label: 'Account', hint: 'Identity and sign-in' },
  { id: 'data', icon: 'Download', label: 'Your data', hint: 'Export your records' },
  {
    id: 'connections',
    icon: 'ShieldCheck',
    label: 'Connections',
    hint: 'Provider status',
    staffOnly: true,
  },
];

const PREFERENCES = [
  ['email', 'Community announcements', 'Email updates from your community.'],
  ['renewals', 'Membership reminders', 'A nudge before your membership runs out.'],
  ['events', 'Event reminders', 'A reminder before an event you booked starts.'],
  ['weekly', 'Weekly roundup', 'Events and community projects in one digest.'],
] as const;

export function AccountSettings() {
  const { data, update, toast } = useStore();
  const { user, role, can, clubId, clubs } = useSession();
  const [params, setParams] = useSearchParams();
  const [health, setHealth] = useState<Health | null>(null);
  const [healthFailed, setHealthFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState('');

  const isStaff = role === 'admin' || role === 'college';
  const tabs = TABS.filter((t) => !t.staffOnly || isStaff);
  const requested = params.get('tab');
  const tab: TabId = tabs.find((t) => t.id === requested)?.id ?? 'notifications';
  const clubName = clubs.find((c) => c.id === clubId)?.name || 'this club';

  const refresh = async () => {
    setLoading(true);
    try {
      const base =
        (import.meta as unknown as { env: Record<string, string> }).env.VITE_API_URL || '/api';
      const response = await fetch(`${base}/health`);
      if (!response.ok) throw new Error();
      setHealth(await response.json());
      setHealthFailed(false);
    } catch {
      setHealth(null);
      setHealthFailed(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'connections') void refresh();
  }, [tab]);

  const exportScope = can('manage_members')
    ? 'Everything in this club’s workspace: members, events, finances, orders, and the audit trail.'
    : can('view_finance')
      ? 'This club’s transactions and audit trail.'
      : 'Your own membership, tickets, orders, and assigned tasks in this club.';

  const backup = () => {
    const records = can('manage_members')
      ? data
      : can('view_finance')
        ? { transactions: data.transactions, audit: data.audit }
        : {
            memberships: data.members.filter((m) => m.email === user.email),
            tickets: data.tickets.filter((t) => t.email === user.email),
            orders: data.orders.filter((o) => o.name === user.name),
            tasks: data.tasks.filter((t) => t.assignee === user.name),
          };
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(records, null, 2)], { type: 'application/json' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = `skyline-${clubId}-${role}-backup.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast('Export downloaded.');
  };

  const connections: [string, boolean | undefined, string, string][] = [
    [
      'AI drafting',
      health?.ai.configured,
      'Drafts announcements for a person to review before publishing.',
      'Setup needed',
    ],
    [
      'WhatsApp messaging',
      health?.whatsapp.configured,
      'Sends approved templates to members who opted in.',
      'Setup needed',
    ],
    [
      'Shared workspace',
      cloudMode,
      cloudMode
        ? 'Club data is stored in the cloud and shared across devices.'
        : 'Data stays in this browser until the cloud workspace is deployed.',
      'Not deployed',
    ],
  ];

  return (
    <>
      <PageHeader
        eyebrow="YOUR ACCOUNT"
        title="Settings"
        description={`Notifications, sign-in, and your data for ${clubName}.`}
      />
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Settings sections">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              className={tab === t.id ? 'active' : ''}
              aria-current={tab === t.id ? 'page' : undefined}
              onClick={() => setParams({ tab: t.id }, { replace: true })}
            >
              <Icon name={t.icon} size={18} />
              <span>
                <strong>{t.label}</strong>
                <small>{t.hint}</small>
              </span>
            </button>
          ))}
        </nav>

        <div className="settings-stack">
          {tab === 'notifications' && (
            <>
              <section className="portal-panel">
                <CardHeader
                  title="What you hear about"
                  subtitle={`Applies to ${clubName} on this device.`}
                />
                <div className="settings-switch-list">
                  {PREFERENCES.map(([key, title, description]) => {
                    const on = data.preferences[key] ?? key === 'events';
                    return (
                      <div className="switch-row" key={key}>
                        <div>
                          <strong>{title}</strong>
                          <p>{description}</p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={on}
                          aria-label={title}
                          className={`switch ${on ? 'on' : ''}`}
                          onClick={() => {
                            update((d) => ({
                              ...d,
                              preferences: {
                                ...d.preferences,
                                [key]: !(d.preferences[key] ?? key === 'events'),
                              },
                            }));
                            toast(`${title} turned ${on ? 'off' : 'on'}.`);
                          }}
                        >
                          <span />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
              <NotificationPreferences />
              <BrowserNotifications />
            </>
          )}

          {tab === 'account' && (
            <>
              <section className="portal-panel">
                <div className="settings-identity">
                  <Avatar name={user.name} />
                  <div>
                    <h2>{user.name}</h2>
                    <p>{user.email}</p>
                  </div>
                  <LinkButton to="/app/profile" variant="secondary" icon="UserRound">
                    View profile
                  </LinkButton>
                </div>
                <dl className="detail-list settings-details">
                  <div>
                    <dt>Role in {clubName}</dt>
                    <dd>{roleLabels[role]}</dd>
                  </div>
                  {cloudMode && (
                    <div>
                      <dt>Email</dt>
                      <dd>
                        <Badge tone={user.emailVerified ? 'green' : 'gold'}>
                          {user.emailVerified ? 'Verified' : 'Verification pending'}
                        </Badge>
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt>Account type</dt>
                    <dd>{cloudMode ? 'Campus account' : 'Demo persona'}</dd>
                  </div>
                </dl>
                <p className="settings-note">
                  {cloudMode
                    ? 'Staff roles are assigned by a campus administrator.'
                    : 'Switch persona from the account menu to see another role. Nothing here grants staff permissions.'}
                </p>
              </section>

              {cloudMode && (
                <section className="portal-panel">
                  <CardHeader
                    title="Password"
                    subtitle="Changing it signs you out of your other sessions."
                  />
                  <form
                    className="settings-form"
                    onSubmit={async (event) => {
                      event.preventDefault();
                      const element = event.currentTarget;
                      const form = new FormData(element);
                      if (form.get('password') !== form.get('confirmPassword')) {
                        setPasswordError('The new passwords do not match.');
                        return;
                      }
                      setPasswordError('');
                      setPasswordBusy(true);
                      try {
                        await backendPost('/auth/password', {
                          currentPassword: form.get('currentPassword'),
                          password: form.get('password'),
                        });
                        element.reset();
                        toast('Password changed. Other sessions have been signed out.');
                      } catch (error) {
                        setPasswordError(
                          error instanceof Error ? error.message : 'Password change failed.',
                        );
                      } finally {
                        setPasswordBusy(false);
                      }
                    }}
                  >
                    <Field label="Current password">
                      <input
                        type="password"
                        name="currentPassword"
                        autoComplete="current-password"
                        required
                      />
                    </Field>
                    <div className="settings-form-row">
                      <Field label="New password" hint="At least 12 characters.">
                        <input
                          type="password"
                          name="password"
                          autoComplete="new-password"
                          minLength={12}
                          maxLength={128}
                          required
                        />
                      </Field>
                      <Field label="Confirm new password">
                        <input
                          type="password"
                          name="confirmPassword"
                          autoComplete="new-password"
                          minLength={12}
                          maxLength={128}
                          required
                        />
                      </Field>
                    </div>
                    {passwordError && (
                      <p className="inline-error" role="alert">
                        {passwordError}
                      </p>
                    )}
                    <div>
                      <Button type="submit" disabled={passwordBusy}>
                        {passwordBusy ? 'Saving…' : 'Change password'}
                      </Button>
                    </div>
                  </form>
                </section>
              )}
            </>
          )}

          {tab === 'data' && (
            <section className="portal-panel">
              <CardHeader
                title="Export your records"
                subtitle="A JSON file, saved to this device."
              />
              <div className="settings-export">
                <Icon name="Download" size={20} />
                <div>
                  <strong>What’s included for a {roleLabels[role].toLowerCase()}</strong>
                  <p>{exportScope}</p>
                </div>
              </div>
              <Button icon="Download" onClick={backup}>
                Download export
              </Button>
              <p className="settings-note">
                {cloudMode
                  ? 'The export reflects what is loaded in this workspace right now.'
                  : 'Demo data lives in this browser. Clearing site data removes it, so export first if you want a copy.'}
              </p>
            </section>
          )}

          {tab === 'connections' && (
            <section className="portal-panel">
              <CardHeader
                title="Connections"
                subtitle="Status only. Provider credentials stay on the server."
                action={
                  <Button
                    variant="secondary"
                    icon="ArrowDownUp"
                    disabled={loading}
                    onClick={() => void refresh()}
                  >
                    {loading ? 'Checking…' : 'Check again'}
                  </Button>
                }
              />
              <div className="settings-connection-list">
                {connections.map(([title, configured, description, offLabel]) => (
                  <div className="settings-connection" key={title}>
                    <div>
                      <strong>{title}</strong>
                      <p>{description}</p>
                    </div>
                    <Badge tone={configured ? 'green' : 'gold'}>
                      {configured
                        ? 'Connected'
                        : loading && title !== 'Shared workspace'
                          ? 'Checking…'
                          : offLabel}
                    </Badge>
                  </div>
                ))}
              </div>
              {healthFailed && !loading && (
                <p className="inline-error" role="alert">
                  Could not reach the server to check AI and WhatsApp status.
                </p>
              )}
              <p className="settings-note">
                Credentials are set in the server environment by whoever deploys the workspace.
              </p>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
