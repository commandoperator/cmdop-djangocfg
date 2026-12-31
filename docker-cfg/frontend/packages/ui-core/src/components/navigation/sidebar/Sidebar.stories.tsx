import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { FileText, Home, MoreHorizontal, Settings, Users } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from '@djangocfg/ui-core/components';

const meta = {
  title: 'Packages/UI Core/Navigation/Sidebar',
  tags: ['autodocs'],
  parameters: { layout: 'fullscreen' },
} satisfies Meta;

export default meta;

type Story = StoryObj;

const navItems = [
  { title: 'Dashboard', icon: Home, href: '/dashboard' },
  { title: 'Users', icon: Users, href: '/users' },
  { title: 'Logs', icon: FileText, href: '/logs' },
  { title: 'Settings', icon: Settings, href: '/settings' },
];

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <SidebarInset>
      <header className="flex h-12 items-center gap-2 border-b px-3">
        <SidebarTrigger />
        <span className="text-sm font-medium">App</span>
      </header>
      <main className="p-4 text-sm text-muted-foreground">{children}</main>
    </SidebarInset>
  );
}

export const Default: Story = {
  render: () => (
    <div className="h-[480px] w-full overflow-hidden">
      <SidebarProvider defaultOpen>
        <Sidebar collapsible="icon">
          <SidebarHeader>
            <div className="px-2 py-1.5 text-sm font-semibold">My App</div>
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupContent>
                <SidebarMenu>
                  {navItems.map((item) => (
                    <SidebarMenuItem key={item.title}>
                      <SidebarMenuButton asChild tooltip={item.title}>
                        <a href={item.href}>
                          <item.icon />
                          <span>{item.title}</span>
                        </a>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
          <SidebarFooter>
            <div className="px-2 py-1.5 text-xs text-muted-foreground">v1.0.0</div>
          </SidebarFooter>
        </Sidebar>
        <Shell>Toggle the sidebar from the header trigger or ⌘B.</Shell>
      </SidebarProvider>
    </div>
  ),
};

export const Collapsed: Story = {
  render: () => (
    <div className="h-[480px] w-full overflow-hidden">
      <SidebarProvider defaultOpen={false}>
        <Sidebar collapsible="icon">
          <SidebarHeader>
            <div className="px-2 py-1.5 text-sm font-semibold">App</div>
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupContent>
                <SidebarMenu>
                  {navItems.map((item) => (
                    <SidebarMenuItem key={item.title}>
                      <SidebarMenuButton asChild tooltip={item.title}>
                        <a href={item.href}>
                          <item.icon />
                          <span>{item.title}</span>
                        </a>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
        </Sidebar>
        <Shell>Sidebar starts collapsed to icon rail.</Shell>
      </SidebarProvider>
    </div>
  ),
};

export const WithGroups: Story = {
  render: () => (
    <div className="h-[560px] w-full overflow-hidden">
      <SidebarProvider defaultOpen>
        <Sidebar collapsible="icon">
          <SidebarHeader>
            <div className="px-2 py-1.5 text-sm font-semibold">Workspace</div>
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupLabel>Platform</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton asChild tooltip="Dashboard">
                      <a href="/dashboard">
                        <Home />
                        <span>Dashboard</span>
                      </a>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton asChild tooltip="Users">
                      <a href="/users">
                        <Users />
                        <span>Users</span>
                      </a>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
            <SidebarGroup>
              <SidebarGroupLabel>System</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton asChild tooltip="Logs">
                      <a href="/logs">
                        <FileText />
                        <span>Logs</span>
                      </a>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton asChild tooltip="Settings">
                      <a href="/settings">
                        <Settings />
                        <span>Settings</span>
                      </a>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
        </Sidebar>
        <Shell>Two labelled groups (Platform / System).</Shell>
      </SidebarProvider>
    </div>
  ),
};

function MobileNavigation() {
  const { setOpenMobile } = useSidebar();
  return (
    <>
      <Sidebar>
        <SidebarContent>
          <Dialog>
            <DialogTrigger>Account details</DialogTrigger>
            <DialogContent>
              <DialogTitle>Account details</DialogTitle>
              <DialogDescription>Details for the active account.</DialogDescription>
            </DialogContent>
          </Dialog>
          <SidebarMenuButton tooltip="Close navigation" onClick={() => setOpenMobile(false)}>
            Close navigation
          </SidebarMenuButton>
        </SidebarContent>
      </Sidebar>
      <main id="main-content">
        <SidebarTrigger />
        <a href="#main-content">Main content</a>
      </main>
    </>
  );
}

export const MobileKeyboard: Story = {
  tags: ['contract'],
  globals: { viewport: { value: 'iphone14', isRotated: false } },
  render: () => <SidebarProvider><MobileNavigation /></SidebarProvider>,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const slow = { timeout: 3000 }; // the drawer slides out for half a second, and a busy machine takes longer (Stage 2, 2026-12-31)
    const opener = await within(canvasElement).findByRole('button', { name: 'Open menu' });
    opener.focus();
    await userEvent.keyboard('{Enter}');
    const drawer = await page.findByRole('dialog', { name: 'Sidebar' }, slow);
    const expectFocusInside = () => expect(drawer.contains(canvasElement.ownerDocument.activeElement)).toBe(true);
    await waitFor(expectFocusInside, slow);
    for (const shift of [false, false, false, true, true, true]) {
      await userEvent.tab({ shift });
      await expectFocusInside();
    }

    const details = within(drawer).getByRole('button', { name: 'Account details' });
    await userEvent.click(details);
    const nested = await page.findByRole('dialog', { name: 'Account details' }, slow);
    await waitFor(() => expect(nested.contains(canvasElement.ownerDocument.activeElement)).toBe(true), slow);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(details).toHaveFocus(), slow);
    await userEvent.tab();
    await expect(within(drawer).getByRole('button', { name: 'Close navigation' })).toHaveFocus();

    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(opener).toHaveFocus(), slow);
    await userEvent.click(opener);
    const reopened = await page.findByRole('dialog', { name: 'Sidebar' }, slow);
    await userEvent.click(within(reopened).getByRole('button', { name: 'Close navigation' }));
    await waitFor(() => expect(opener).toHaveFocus(), slow);
  },
};

/**
 * Closing from inside returns focus to the opener even when frames are fast. A headless browser under load can run
 * animation frames much faster than 60 per second; a focus follower bounded by a frame count then gave up before the
 * closing panel unmounted, and focus fell to <body> (Stage 2, 2026-12-17). Frames here come every millisecond.
 */
export const CloseFocusFastFramesSafety: Story = {
  tags: ['contract'],
  globals: { viewport: { value: 'iphone14', isRotated: false } },
  render: () => <SidebarProvider><MobileNavigation /></SidebarProvider>,
  play: async ({ canvasElement }) => {
    const win = canvasElement.ownerDocument.defaultView!;
    const page = within(canvasElement.ownerDocument.body);
    const opener = await within(canvasElement).findByRole('button', { name: 'Open menu' });
    await userEvent.click(opener);
    const drawer = await page.findByRole('dialog', { name: 'Sidebar' });
    const realFrame = win.requestAnimationFrame;
    win.requestAnimationFrame = (callback: FrameRequestCallback) => win.setTimeout(() => callback(win.performance.now()), 1);
    try {
      await userEvent.click(within(drawer).getByRole('button', { name: 'Close navigation' }));
      await waitFor(() => expect(opener).toHaveFocus(), { timeout: 3000 });
    } finally {
      win.requestAnimationFrame = realFrame;
    }
  },
};

function BreakpointNavigation() {
  return (
    <>
      <Sidebar collapsible="icon">
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                {navItems.map((item) => (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton asChild tooltip={item.title}>
                      <a href={item.href}>
                        <item.icon />
                        <span>{item.title}</span>
                      </a>
                    </SidebarMenuButton>
                    <SidebarMenuAction showOnHover aria-label={`More for ${item.title}`}>
                      <MoreHorizontal />
                    </SidebarMenuAction>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
      </Sidebar>
      <Shell>On a 768px tablet this sidebar is a drawer: the side panel starts at 1024px.</Shell>
    </>
  );
}

/**
 * `mobileBreakpoint="lg"`: tablets get the phone navigation (a drawer behind the menu button) and the side panel
 * starts at 1024px. The default `md` switches at 768px, as `useIsMobile()` does.
 */
export const TabletDrawer: Story = {
  tags: ['contract'],
  globals: { viewport: { value: 'ipadMini', isRotated: false } },
  render: () => (
    <div className="h-[480px] w-full overflow-hidden">
      <SidebarProvider mobileBreakpoint="lg">
        <BreakpointNavigation />
      </SidebarProvider>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const view = canvasElement.ownerDocument.defaultView!;
    const canvas = within(canvasElement);
    // Whatever width the runner gives, the trigger follows the provider's breakpoint, not the fixed 768px one.
    if (view.matchMedia('(max-width: 1023px)').matches) {
      const opener = await canvas.findByRole('button', { name: 'Open menu' });
      expect(canvasElement.querySelector('[data-side]')).toBeNull();
      await userEvent.click(opener);
      const drawer = await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: 'Sidebar' });
      await expect(within(drawer).getByRole('link', { name: 'Users' })).toBeVisible();
      // No hover on a tablet: a hover-only action is shown in the drawer, not left at opacity 0.
      const action = within(drawer).getByRole('button', { name: 'More for Users' });
      expect(view.getComputedStyle(action).opacity).toBe('1');
    } else {
      await expect(await canvas.findByRole('button', { name: 'Toggle sidebar' })).toBeInTheDocument();
    }
  },
};
