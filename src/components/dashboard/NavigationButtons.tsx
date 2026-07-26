import { MapPin, Navigation, Car, Bike, Train } from 'lucide-react';
import { useT } from '@/i18n/useT';

interface Props {
  originLabel: string;
  venueLabel: string;
}

/**
 * One-click navigation. Each button opens the right app with a pre-filled
 * route. We use public URL schemes; in production these are enriched with
 * real coordinates from the Maps service.
 */
export function NavigationButtons({ originLabel, venueLabel }: Props) {
  const { t } = useT();
  const o = encodeURIComponent(originLabel);
  const v = encodeURIComponent(venueLabel);

  const links = [
    {
      key: 'gmaps',
      label: 'navBtn.googleMaps',
      icon: MapPin,
      href: `https://www.google.com/maps/dir/?api=1&origin=${o}&destination=${v}&travelmode=driving`,
    },
    {
      key: 'amap',
      label: 'navBtn.gaode',
      icon: Navigation,
      href: `https://uri.amap.com/navigation?to=&toname=${v}&from=${o}&fromname=${o}&mode=car&src=flightguard`,
    },
    {
      key: 'uber',
      label: 'navBtn.uber',
      icon: Car,
      href: `https://m.uber.com/ul/?action=setPickup&destination=${v}`,
    },
    {
      key: 'taxi',
      label: 'navBtn.taxi',
      icon: Bike,
      href: `https://www.google.com/maps/dir/?api=1&origin=${o}&destination=${v}&travelmode=driving`,
    },
    {
      key: 'apple',
      label: 'navBtn.appleMaps',
      icon: Train,
      href: `https://maps.apple.com/?saddr=${o}&daddr=${v}&dirflg=d`,
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {links.map((l) => {
        const Icon = l.icon;
        return (
          <a
            key={l.key}
            href={l.href}
            target="_blank"
            rel="noreferrer"
            className="btn-ghost justify-start text-left"
          >
            <Icon size={16} className="text-brand-400" />
            <span className="truncate">{t(l.label)}</span>
          </a>
        );
      })}
    </div>
  );
}
