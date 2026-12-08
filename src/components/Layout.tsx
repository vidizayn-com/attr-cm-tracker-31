
import React, { useEffect, useState } from 'react';
import { useUser } from '@/contexts/UserContext';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  Sidebar,
  SidebarContent,
  SidebarProvider,
  SidebarTrigger,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarFooter,
  useSidebar,
} from '@/components/ui/sidebar';
import { LayoutDashboard, Users, BookOpen, FileText, Bell, UserCheck, UserPlus, Search, LogOut, UserCog, ChevronDown } from 'lucide-react';
import ConsentDialog from '@/components/ConsentDialog';
import InviteDialog from '@/components/InviteDialog';
import ReportReminderDialog from '@/components/ReportReminderDialog';
import { strapiGet, strapiPost } from '@/lib/strapiClient';
import { reportDeadlineText, daysUntilReportDeadline, REPORT_DUE_SOON_DAYS } from '@/lib/patientSchema';

type DeadlineNotification = {
  patientId: number;
  documentId: string;
  fullName: string;
  reportDeadline: string;
  daysLeft: number;
  isOverdue: boolean;
};

type RejectionNotification = {
  id: number;
  patientId: number;
  patientDocumentId: string;
  patientIdentifier: string;
  rejectingPhysicianName: string;
  rejectionTime: string;
};

interface LayoutProps {
  children: React.ReactNode;
  showNavigation?: boolean;
}

const allNavigationItems = [
  { title: 'Dashboard', url: '/dashboard', icon: LayoutDashboard, roles: 'all' },
  { title: 'Patients', url: '/patients', icon: Users, roles: 'all' },
  { title: 'Patient Pool', url: '/patients/pool', icon: UserCheck, roles: 'all' },
  { title: 'Report Tracker', url: '/report-tracker', icon: FileText, roles: 'Cardiology' },
  { title: 'Resources', url: '/resources', icon: BookOpen, roles: 'all' },
];

/**
 * Exactly one nav item is active: the one whose URL is the longest prefix of the
 * current path. /patients/pool → "Patient Pool" only; /patients/123 → "Patients".
 */
function activeNavUrl(pathname: string, urls: string[]): string | null {
  let best: string | null = null;
  for (const url of urls) {
    if (pathname === url || pathname.startsWith(url + '/')) {
      if (!best || url.length > best.length) best = url;
    }
  }
  return best;
}

/** Section label shown in the top bar, derived from the route. */
function sectionTitle(pathname: string): string {
  if (pathname.startsWith('/patients/pool')) return 'Patient Pool';
  if (pathname === '/patients/register' || pathname === '/patients/new' || pathname === '/patient-registration') return 'Patients / Register';
  if (/^\/patients\/[^/]+\/assign/.test(pathname)) return 'Patients / Assign';
  if (/^\/patients\/[^/]+\/edit/.test(pathname)) return 'Patients / Edit';
  if (/^\/patients\/[^/]+/.test(pathname)) return 'Patients / Patient record';
  if (pathname.startsWith('/patients')) return 'Patients';
  if (pathname.startsWith('/report-tracker')) return 'Report Tracker';
  if (pathname.startsWith('/report-details')) return 'Report Tracker / Report';
  if (pathname.startsWith('/resources')) return 'Resources';
  if (pathname.startsWith('/calendar')) return 'Calendar';
  if (pathname.startsWith('/profile')) return 'Profile';
  return 'Dashboard';
}

/** Report-deadline + reassignment notifications (same API and rules as before, now shared by the top bar). */
function useNotifications() {
  const [deadlineNotifications, setDeadlineNotifications] = useState<DeadlineNotification[]>([]);
  const [rejectionNotifications, setRejectionNotifications] = useState<RejectionNotification[]>([]);

  useEffect(() => {
    const token = localStorage.getItem('doctor_token');
    if (!token) return;

    (async () => {
      try {
        const data = await strapiGet<any>('/api/auth/doctor/my-patients');
        const primary = Array.isArray(data?.primaryPatients) ? data.primaryPatients : [];
        const consulting = Array.isArray(data?.consultingPatients) ? data.consultingPatients : [];
        const allPatients = [...primary, ...consulting];

        const deadlines: DeadlineNotification[] = [];
        const seenIds = new Set<number>();

        for (const p of allPatients) {
          if (!p || !p.reportDeadline || p.statu !== 'Follow Up' || seenIds.has(p.id)) continue;
          seenIds.add(p.id);

          const diffDays = daysUntilReportDeadline(p.reportDeadline);
          if (diffDays === null) continue;

          if (diffDays <= REPORT_DUE_SOON_DAYS) {
            deadlines.push({
              patientId: p.id,
              documentId: p.documentId,
              fullName: `${p.firstName || ''} ${p.lastName || ''}`.trim() || `Patient #${p.id}`,
              reportDeadline: p.reportDeadline,
              daysLeft: diffDays,
              isOverdue: diffDays < 0,
            });
          }
        }

        // Sort: overdue first, then by closest deadline
        deadlines.sort((a, b) => a.daysLeft - b.daysLeft);
        setDeadlineNotifications(deadlines);
        setRejectionNotifications(Array.isArray(data?.rejectionNotifications) ? data.rejectionNotifications : []);
      } catch (e) {
        console.warn('Failed to load deadline notifications:', e);
      }
    })();
  }, []);

  return { deadlineNotifications, rejectionNotifications, setRejectionNotifications };
}

function AppSidebar() {
  const location = useLocation();
  const { isMobile, setOpenMobile } = useSidebar();
  const { currentUser } = useUser();

  const navigationItems = allNavigationItems.filter(
    item => item.roles === 'all' || item.roles === currentUser?.role
  );
  const activeUrl = activeNavUrl(location.pathname, navigationItems.map(i => i.url));

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border">
      <SidebarHeader className="h-14 justify-center border-b border-sidebar-border px-3 py-0">
        <Link to="/dashboard" className="flex items-center gap-2.5 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring" onClick={() => isMobile && setOpenMobile(false)}>
          <img
            src="/brand/logo-white.png"
            alt=""
            className="h-8 w-8 shrink-0 object-contain"
          />
          <span className="truncate text-[15px] font-semibold tracking-tight text-white group-data-[collapsible=icon]:hidden">
            ATTR Navigator
          </span>
        </Link>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup className="px-2 py-3">
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              {navigationItems.map((item) => {
                const isActive = item.url === activeUrl;
                return (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton
                      asChild
                      isActive={isActive}
                      tooltip={item.title}
                      className="h-9 gap-3 px-2.5 text-[14px] text-sidebar-foreground hover:bg-sidebar-accent hover:text-white data-[active=true]:bg-sidebar-accent data-[active=true]:font-semibold data-[active=true]:text-white data-[active=true]:[&>svg]:text-sidebar-primary"
                    >
                      <Link
                        to={item.url}
                        aria-current={isActive ? 'page' : undefined}
                        onClick={() => isMobile && setOpenMobile(false)}
                      >
                        <item.icon className="!size-[18px]" aria-hidden="true" />
                        <span>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border p-2">
        <div className="flex items-center gap-2.5 px-1.5 py-1 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
          <Avatar className="h-7 w-7 shrink-0">
            <AvatarFallback className="bg-sidebar-accent text-[11px] font-semibold text-white">
              {currentUser?.avatarFallback || '?'}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <div className="truncate text-[13px] font-medium text-white">{currentUser?.name || 'User'}</div>
            <div className="truncate text-xs text-sidebar-foreground/80">{currentUser?.role || ''}</div>
          </div>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}

function NotificationsMenu() {
  const navigate = useNavigate();
  const { currentUser } = useUser();
  const { deadlineNotifications, rejectionNotifications, setRejectionNotifications } = useNotifications();
  const [showReportReminder, setShowReportReminder] = useState(false);

  useEffect(() => {
    const isCardio = currentUser?.role === 'Cardiology' || currentUser?.role === 'Cardiologist';
    if (currentUser && isCardio && currentUser.consentAsked) {
      if (deadlineNotifications.length > 0 && !sessionStorage.getItem('reportReminderShown')) {
          setShowReportReminder(true);
          sessionStorage.setItem('reportReminderShown', 'true');
      }
    }
  }, [currentUser, deadlineNotifications]);

  const handleNotificationClick = async (notifId: number, documentId: string) => {
    try {
      await strapiPost('/api/auth/doctor/notifications/mark-read', { notificationId: notifId });
      setRejectionNotifications(prev => prev.filter(n => n.id !== notifId));
    } catch (err) {
      console.warn("Failed to mark notification as read", err);
    }
    navigate(`/patients/${documentId}`);
  };

  const totalNotifications = deadlineNotifications.length + rejectionNotifications.length;
  const countLabel = totalNotifications > 9 ? '9+' : String(totalNotifications);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            aria-label={totalNotifications > 0 ? `Notifications, ${totalNotifications} unread` : 'Notifications'}
            className="relative inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
            {totalNotifications > 0 && (
              <span className="absolute right-1 top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-status-overdue px-1 text-[10px] font-semibold leading-none text-white tabular-nums ring-2 ring-card">
                {countLabel}
              </span>
            )}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-[22rem] max-h-[26rem] overflow-y-auto p-0 shadow-overlay">
          <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-popover px-3 py-2.5">
            <h3 className="text-sm font-semibold">Notifications</h3>
            {totalNotifications > 0 && <span className="text-xs text-muted-foreground tabular-nums">{totalNotifications} open</span>}
          </div>

          {totalNotifications > 0 ? (
            <div className="divide-y divide-border">
              {rejectionNotifications.map((n) => (
                <DropdownMenuItem
                  key={`rejection-${n.id}`}
                  className="cursor-pointer rounded-none px-3 py-2.5 focus:bg-accent"
                  onClick={() => handleNotificationClick(n.id, n.patientDocumentId)}
                >
                  <div className="flex w-full items-start gap-3">
                    <span className="status-chip status-overdue mt-0.5 shrink-0">Reassign</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-medium text-foreground">
                        Patient #{n.patientId} ({n.patientIdentifier}) was rejected
                      </div>
                      <div className="mt-0.5 whitespace-normal text-xs text-muted-foreground">
                        By Dr. {n.rejectingPhysicianName}, {new Date(n.rejectionTime).toLocaleString('tr-TR')}. Review and reassign if necessary.
                      </div>
                    </div>
                  </div>
                </DropdownMenuItem>
              ))}
              {deadlineNotifications.map((n) => (
                <DropdownMenuItem
                  key={`deadline-${n.patientId}`}
                  className="cursor-pointer rounded-none px-3 py-2.5 focus:bg-accent"
                  onClick={() => navigate(`/patients/${n.documentId || n.patientId}`)}
                >
                  <div className="flex w-full items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-medium text-foreground">{n.fullName}</div>
                      <div className="text-xs text-muted-foreground tabular-nums">
                        Report deadline {new Date(n.reportDeadline).toLocaleDateString('tr-TR')}
                      </div>
                    </div>
                    <span className={`status-chip shrink-0 ${n.isOverdue ? 'status-overdue' : 'status-due'}`}>
                      {reportDeadlineText(n.daysLeft).label}
                    </span>
                  </div>
                </DropdownMenuItem>
              ))}
            </div>
          ) : (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">
              No notifications. Report deadlines within 20 days and reassignment alerts appear here.
            </div>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <ReportReminderDialog open={showReportReminder} onOpenChange={setShowReportReminder} notifications={deadlineNotifications} />
    </>
  );
}

function UserMenu({ onInvite }: { onInvite: () => void }) {
  const navigate = useNavigate();
  const { currentUser, logout } = useUser();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          aria-label="User menu"
          className="inline-flex h-9 items-center gap-2 rounded-md pl-1 pr-1.5 text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Avatar className="h-7 w-7">
            <AvatarFallback className="bg-primary text-[11px] font-semibold text-primary-foreground">
              {currentUser?.avatarFallback || '?'}
            </AvatarFallback>
          </Avatar>
          <span className="hidden max-w-[10rem] truncate font-medium text-foreground lg:inline">{currentUser?.name || 'User'}</span>
          <ChevronDown className="hidden h-4 w-4 text-muted-foreground lg:inline" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56 shadow-overlay">
        <DropdownMenuLabel className="font-normal">
          <div className="truncate text-sm font-medium">{currentUser?.name || 'User'}</div>
          <div className="truncate text-xs text-muted-foreground">{currentUser?.role || ''}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="cursor-pointer" onClick={() => navigate('/profile/edit')}>
          <UserCog className="mr-2 h-4 w-4" aria-hidden="true" />
          Edit Profile
        </DropdownMenuItem>
        {currentUser?.canInvite && (
          <DropdownMenuItem className="cursor-pointer" onClick={onInvite}>
            <UserPlus className="mr-2 h-4 w-4" aria-hidden="true" />
            Invite New Member
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="cursor-pointer text-status-overdue focus:text-status-overdue" onClick={logout}>
          <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
          Logout
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Global patient search. The term is handed to the Patient List through router
 * state rather than the URL, so patient names never end up in server logs or
 * browser history (KVKK).
 */
function GlobalSearch() {
  const navigate = useNavigate();
  const [term, setTerm] = useState('');
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    navigate('/patients', { state: { search: term.trim() } });
  };
  return (
    <>
      <form role="search" onSubmit={submit} className="relative hidden w-full max-w-sm sm:block">
        <label htmlFor="global-patient-search" className="sr-only">Search patients</label>
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <input
          id="global-patient-search"
          type="search"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Search patients by name or ID"
          className="h-9 w-full rounded-md border border-input bg-background pl-8 pr-3 text-sm text-foreground placeholder:text-muted-foreground transition-colors focus:border-primary focus:bg-card focus:outline-none focus:ring-2 focus:ring-ring/25"
        />
      </form>
      <Link
        to="/patients"
        aria-label="Search patients"
        className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground sm:hidden"
      >
        <Search className="h-[18px] w-[18px]" aria-hidden="true" />
      </Link>
    </>
  );
}

const Layout: React.FC<LayoutProps> = ({ children, showNavigation = true }) => {
  const location = useLocation();
  const [showInviteDialog, setShowInviteDialog] = useState(false);

  if (!showNavigation) {
    return (
      <div className="min-h-screen bg-background">
        {children}
      </div>
    );
  }

  const section = sectionTitle(location.pathname);

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full bg-background">
        <AppSidebar />

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-card px-3 sm:px-4 lg:px-6">
            <SidebarTrigger className="h-9 w-9 text-muted-foreground hover:text-foreground" />
            <div className="h-5 w-px bg-border" aria-hidden="true" />
            <div className="min-w-0 shrink truncate text-sm font-medium text-muted-foreground">
              {section.split(' / ').map((part, i, arr) => (
                <span key={part} className={i === arr.length - 1 ? 'text-foreground' : ''}>
                  {part}{i < arr.length - 1 && <span className="mx-1.5 text-border">/</span>}
                </span>
              ))}
            </div>
            <div className="ml-auto flex flex-1 items-center justify-end gap-1 sm:gap-2">
              <GlobalSearch />
              <NotificationsMenu />
              <UserMenu onInvite={() => setShowInviteDialog(true)} />
            </div>
          </header>

          <main className="mx-auto w-full max-w-[1600px] flex-1 overflow-x-clip px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
            {children}
          </main>
        </div>
      </div>
      <InviteDialog open={showInviteDialog} onOpenChange={setShowInviteDialog} />
      <ConsentDialog />
    </SidebarProvider>
  );
};

export default Layout;
