import { GitFork, MessageSquare } from 'lucide-react';
import { settings } from '@core/settings';

const channels = [
  { icon: GitFork, label: 'GitHub Issues', value: 'Report a bug', href: settings.contact.issues },
  { icon: MessageSquare, label: 'GitHub Discussions', value: 'Ask the community', href: settings.contact.discussions },
];

export function Contacts() {
  return (
    <div className="contacts">
      {channels.map(({ icon: Icon, label, value, href }) => (
        <a key={label} className="contacts__card" href={href} target="_blank" rel="noreferrer">
          <span className="contacts__icon" aria-hidden="true"><Icon size={20} strokeWidth={2} /></span>
          <span className="contacts__body">
            <span className="contacts__label">{label}</span>
            <span className="contacts__value">{value}</span>
          </span>
        </a>
      ))}
    </div>
  );
}
