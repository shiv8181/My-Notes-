import { useState, useRef, useEffect } from 'react';
import {
  BookOpen,
  Download,
  FilePlus2,
  FolderPlus,
  LogOut,
  Plus,
  Search,
  Upload,
  X,
} from 'lucide-react';
import type { NavTab } from '../types';

interface WorkspaceHeaderProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  userName: string;
  isLocalMode?: boolean;
  onBackupLibrary: () => void;
  onSignOut: () => void;
  onNewFolder: () => void;
  onNewDocument: () => void;
  onImportDocx: () => void;
  isEditorOpen: boolean;
}

export function WorkspaceHeader({
  activeTab,
  onSelectTab,
  searchQuery,
  onSearchChange,
  userName,
  isLocalMode = false,
  onBackupLibrary,
  onSignOut,
  onNewFolder,
  onNewDocument,
  onImportDocx,
  isEditorOpen,
}: WorkspaceHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const navItems: { id: NavTab; label: string }[] = [
    { id: 'home', label: 'Home' },
    { id: 'folders', label: 'Folders' },
    { id: 'tags', label: 'Tags' },
    { id: 'recent', label: 'Recent' },
  ];

  const initials = (userName || 'R')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <header className="sticky top-0 z-30 bg-gradient-to-b from-[#1A2538] to-[#23324A] text-white border-b border-white/10 no-print">
      {/* Row 1: Brand + Desktop Nav + Primary Actions */}
      <div className="px-4 sm:px-6 h-14 flex items-center justify-between gap-4 sm:gap-8">
        {/* Brand */}
        <button
          onClick={() => onSelectTab('folders')}
          className="flex items-center gap-2.5 text-white hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
        >
          <BookOpen className="w-5 h-5 text-[#E8B85A] shrink-0" />
          <span className="text-[17px] font-semibold tracking-tight whitespace-nowrap shrink-0">
            My Notes
          </span>
        </button>

        {/* Desktop navigation links */}
        <nav className="hidden lg:flex items-center gap-7 text-sm font-medium">
          {navItems.map((item) => {
            const active = activeTab === item.id && !isEditorOpen;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                  active
                    ? 'text-white border-[#E8B85A]'
                    : 'text-slate-300 border-transparent hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Right actions */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Desktop search inside bar */}
          <div className="hidden md:flex relative items-center w-64 lg:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search notes and folders..."
              aria-label="Search notes and folders"
              className="w-full h-9 pl-9 pr-8 rounded-lg bg-[#131C2B]/70 border border-white/15 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#E8B85A]/70 transition-colors"
            />
            {searchQuery && (
              <button
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                className="absolute right-2 p-1 text-slate-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Create + dropdown */}
          <div className="relative" ref={menuRef}>
            <button
              onClick={() => setMenuOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 h-9 px-3 sm:px-3.5 rounded-lg bg-[#D49A2A] hover:bg-[#C28A20] text-[#131C2B] text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
            >
              <Plus className="w-4 h-4 shrink-0" strokeWidth={2.5} />
              <span>New</span>
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-52 bg-white text-slate-800 rounded-xl shadow-lg border border-slate-200 py-1.5 z-50"
              >
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onNewFolder();
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm hover:bg-slate-50 transition-colors text-left"
                >
                  <FolderPlus className="w-4 h-4 text-[#C28A20] shrink-0" />
                  <span>New Folder</span>
                </button>
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onNewDocument();
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm hover:bg-slate-50 transition-colors text-left"
                >
                  <FilePlus2 className="w-4 h-4 text-[#1D5FA7] shrink-0" />
                  <span>New Note / .docx</span>
                </button>
                <div className="my-1 border-t border-slate-100" />
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onImportDocx();
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm hover:bg-slate-50 transition-colors text-left"
                >
                  <Upload className="w-4 h-4 text-slate-600 shrink-0" />
                  <span>Import .docx File</span>
                </button>
              </div>
            )}
          </div>

          {/* Account avatar menu */}
          <div className="relative" ref={accountRef}>
            <button
              onClick={() => setAccountOpen((o) => !o)}
              aria-label="Account menu"
              className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-semibold text-white flex items-center justify-center transition-colors shrink-0"
            >
              {initials || 'R'}
            </button>
            {accountOpen && (
              <div className="absolute right-0 mt-2 w-56 bg-white text-slate-800 rounded-xl shadow-lg border border-slate-200 py-1.5 z-50">
                <div className="px-3.5 py-2 border-b border-slate-100">
                  <p className="text-xs text-slate-500">
                    {isLocalMode ? 'Storage mode' : 'Signed in as'}
                  </p>
                  <p className="text-sm font-medium text-slate-900 truncate">
                    {isLocalMode ? 'Offline on This Device' : userName || 'Reader'}
                  </p>
                </div>
                <button
                  onClick={() => {
                    setAccountOpen(false);
                    onBackupLibrary();
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-slate-700 hover:bg-slate-50 transition-colors text-left"
                >
                  <Download className="w-4 h-4 shrink-0 text-slate-500" />
                  <span>Backup Library (.json)</span>
                </button>
                <div className="my-1 border-t border-slate-100" />
                <button
                  onClick={() => {
                    setAccountOpen(false);
                    onSignOut();
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-red-600 hover:bg-red-50 transition-colors text-left"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span>{isLocalMode ? 'Switch Mode' : 'Sign Out'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Row 2 (mobile only, hidden inside active editor to respect 15% mobile sticky cap): full-width search matching screenshot */}
      {!isEditorOpen && (
        <div className="md:hidden px-4 pb-3 pt-0.5">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search notes and folders..."
              aria-label="Search notes and folders"
              className="w-full h-9 pl-9 pr-8 rounded-lg bg-[#131C2B]/70 border border-white/15 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#E8B85A]/70"
            />
            {searchQuery && (
              <button
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                className="absolute right-2 p-1 text-slate-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
