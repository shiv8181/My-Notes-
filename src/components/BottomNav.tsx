import { Clock, Folder, Home, Tag } from 'lucide-react';
import type { NavTab } from '../types';

interface BottomNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}

export function BottomNav({ activeTab, onSelectTab }: BottomNavProps) {
  const items: { id: NavTab; label: string; icon: typeof Home }[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'folders', label: 'Folders', icon: Folder },
    { id: 'tags', label: 'Tags', icon: Tag },
    { id: 'recent', label: 'Recent', icon: Clock },
  ];

  return (
    <nav
      aria-label="Primary navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe no-print"
    >
      <div className="grid grid-cols-4 h-15">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
                active ? 'text-[#1A2538]' : 'text-slate-400 hover:text-slate-700'
              }`}
              aria-current={active ? 'page' : undefined}
            >
              <Icon
                className={`w-5 h-5 ${active ? 'text-[#C28A20]' : ''}`}
                strokeWidth={active ? 2.25 : 1.75}
              />
              <span
                className={`text-[11px] leading-tight whitespace-nowrap ${
                  active ? 'font-semibold text-[#1A2538]' : 'font-medium'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
