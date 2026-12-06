import { type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { NavLink, useLocation } from 'react-router';

import { MoreIcon } from '../../lib/icons';
import { ICON_SIZE } from '../../lib/icons';
import { cn } from '../../lib/utils';
import type { NavItem } from '../layout/app-shell';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '../ui/sheet';

// The phone's main navigation (#286): the primary pages as tabs fixed at the bottom, and a More tab that opens the
// other pages in a bottom sheet (Sheet, side="bottom"). From md (768px) the AppShell sidebar takes over and this bar is hidden.
// The bar sits outside AppShell, so the page gets `BottomTabBarSpacer` to keep its last lines clear of the bar.

const tabClass =
  'flex min-h-14 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 px-1 text-caption font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50 aria-[current=page]:text-primary';

const isUnder = (pathname: string, path: string) =>
  path === '/'
    ? pathname === '/'
    : pathname === path || pathname.startsWith(`${path.replace(/\/$/, '')}/`);

const isCurrent = (pathname: string, item: NavItem) =>
  isUnder(pathname, item.to) ||
  (item.activePaths?.some((path) => isUnder(pathname, path)) ?? false);

function TabContent({ Icon, label }: { Icon?: LucideIcon | undefined; label: string }) {
  return (
    <>
      {Icon ? <Icon className={ICON_SIZE.menu} aria-hidden /> : null}
      <span>{label}</span>
    </>
  );
}

function BottomTabBar({
  primary,
  more,
  moreLabel = 'More',
}: {
  primary: NavItem[];
  more: NavItem[];
  moreLabel?: string;
}) {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const moreCurrent = more.some((item) => isCurrent(pathname, item));
  return (
    <>
      <nav
        aria-label="Primary"
        data-slot="bottom-tab-bar"
        className={cn(
          'fixed inset-x-0 bottom-0 z-[var(--z-sticky)] border-t bg-background pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] md:hidden',
        )}
      >
        <ul className="flex">
          {primary.map((item) => (
            <li key={item.to} className="flex flex-1">
              <NavLink
                to={item.to}
                end={item.to === '/'}
                aria-current={isCurrent(pathname, item) ? 'page' : undefined}
                className={tabClass}
              >
                <TabContent Icon={item.icon} label={item.label} />
              </NavLink>
            </li>
          ))}
          <li className="flex flex-1">
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={open}
              aria-current={moreCurrent ? 'page' : undefined}
              onClick={() => setOpen(true)}
              className={tabClass}
            >
              <TabContent Icon={MoreIcon} label={moreLabel} />
            </button>
          </li>
        </ul>
      </nav>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="max-h-[80dvh] overflow-y-auto rounded-t-lg">
          <SheetHeader>
            <SheetTitle>{moreLabel}</SheetTitle>
            <SheetDescription className="sr-only">More pages</SheetDescription>
          </SheetHeader>
          <nav aria-label="More pages" className="pb-2">
            <ul className="flex flex-col gap-1 px-2">
              {more.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    aria-current={isCurrent(pathname, item) ? 'page' : undefined}
                    onClick={() => setOpen(false)}
                    className="flex min-h-12 items-center gap-3 rounded-md px-3 text-body-sm outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-[current=page]:bg-accent aria-[current=page]:font-medium"
                  >
                    {item.icon ? (
                      <item.icon className={cn(ICON_SIZE.menu, 'shrink-0')} aria-hidden />
                    ) : null}
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        </SheetContent>
      </Sheet>
    </>
  );
}

// Empty space as tall as the bar, shown only where the bar is, so page content is not covered.
function BottomTabBarSpacer() {
  return <div aria-hidden className="h-[calc(3.5rem+env(safe-area-inset-bottom))] md:hidden" />;
}

export { BottomTabBar, BottomTabBarSpacer };
