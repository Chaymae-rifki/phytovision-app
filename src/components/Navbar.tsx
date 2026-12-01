import React from "react";
import type { User } from "firebase/auth";
import { LogIn, LogOut } from "lucide-react";

export type NavSection = "scanner" | "assistant" | "historique" | "methode" | "code";

interface NavbarProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  user: User | null;
  authLoading: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeSection,
  onNavigate,
  user,
  authLoading,
  onSignIn,
  onSignOut,
}) => {
  const navItems: { id: NavSection; label: string }[] = [
    { id: "scanner", label: "Diagnostic" },
    { id: "assistant", label: "Assistant IA" },
    { id: "historique", label: "Historique" },
    { id: "methode", label: "Méthode & Sources" },
    { id: "code", label: "Code Python" },
  ];

  const firstName = user?.displayName?.split(" ")[0] || user?.email?.split("@")[0] || "Compte";

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-[#DCE6E0]">
      <div className="max-w-[1160px] mx-auto px-6 h-16 flex items-center justify-between gap-6">
        <button
          type="button"
          onClick={() => onNavigate("scanner")}
          className="text-lg font-semibold tracking-tight text-[#14221B] whitespace-nowrap shrink-0 cursor-pointer"
        >
          PhytoVision
        </button>

        <nav className="hidden md:flex items-center gap-6" aria-label="Navigation principale">
          {navItems.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`text-sm font-medium py-1 transition-colors duration-150 whitespace-nowrap shrink-0 border-b-2 cursor-pointer ${
                  isActive
                    ? "text-[#1B7A57] border-[#1B7A57]"
                    : "text-[#4A5D54] border-transparent hover:text-[#14221B]"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          {authLoading ? (
            <span className="text-xs text-[#6B7F75] whitespace-nowrap">Chargement...</span>
          ) : user ? (
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate("historique")}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#F0F5F2] hover:bg-[#E6F3ED] border border-[#DCE6E0] text-xs font-medium text-[#14221B] whitespace-nowrap cursor-pointer"
                title={user.email || ""}
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={firstName}
                    referrerPolicy="no-referrer"
                    className="w-5 h-5 rounded-full object-cover"
                  />
                ) : (
                  <span className="w-5 h-5 rounded-full bg-[#1B7A57] text-white text-[10px] font-semibold flex items-center justify-center">
                    {firstName.charAt(0).toUpperCase()}
                  </span>
                )}
                <span className="hidden sm:inline max-w-[110px] truncate">{firstName}</span>
              </button>
              <button
                type="button"
                onClick={onSignOut}
                title="Se déconnecter"
                className="p-2 text-[#4A5D54] hover:text-[#9F1239] hover:bg-[#FFF1F2] rounded-lg border border-transparent hover:border-[#FECDD3] transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-[#1B7A57] hover:bg-[#145E43] rounded-lg inline-flex items-center gap-2 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>Connexion Google</span>
            </button>
          )}
        </div>
      </div>

      <nav
        className="md:hidden flex items-center justify-around border-t border-[#E8F0EC] px-2 py-1.5 bg-[#F8FAF9] overflow-x-auto"
        aria-label="Navigation mobile"
      >
        {navItems.map((item) => {
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`text-xs font-medium px-2.5 py-1.5 rounded-md whitespace-nowrap shrink-0 transition-colors ${
                isActive ? "text-[#1B7A57] bg-[#E6F3ED]" : "text-[#4A5D54]"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
