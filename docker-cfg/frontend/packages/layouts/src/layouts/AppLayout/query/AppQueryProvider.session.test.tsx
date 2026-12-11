// @vitest-environment jsdom
import { auth, configureApi, getCfgAccountsProfilePartialUpdateMutationOptions } from '@djangocfg/api';
import { AuthProvider, useSession } from '@djangocfg/api/auth';
import { QueryClient, QueryClientProvider, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import React, { StrictMode, act, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppQueryProvider, QUERY_STALE_TIME_MS } from './AppQueryProvider';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push() {}, replace() {}, prefetch() {}, back() {} }),
  usePathname: () => '/fixture',
  useSearchParams: () => new URLSearchParams(),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const key = ['fixture', 'summary'] as const;
const pair = (id: number, nonce: string) => {
  const token = (kind: string) => [Buffer.from('{"alg":"none"}').toString('base64url'),
    Buffer.from(JSON.stringify({ user_id: id, token_type: kind, jti: nonce, exp: Math.floor(Date.now()/1000)+3600 })).toString('base64url'),
    'fixture'].join('.');
  return { access: token('access'), refresh: token('refresh') };
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(yes => { resolve = yes; });
  return {promise, resolve};
}
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
async function until(check: () => boolean) {
  for (let i=0; i<100; i++) {
    if (check()) return;
    await act(async () => { await sleep(5); });
  }
  throw Error('fixture did not settle');
}
let root: ReturnType<typeof createRoot>;
let el: HTMLDivElement;
let calls: string[];
let clients: Set<QueryClient>;
let blockedFetch: number;
let late: ReturnType<typeof deferred<string>>;
let mutate: (() => void) | undefined;
let active: QueryClient | undefined;
let observations: {version: number; data?: string; principal: string|null; denied: boolean; visible?: string}[];
let deny: boolean;
let fail: boolean;
let hold: boolean;
let routeMounts: number;
let authShellMounts: number;
let signals: AbortSignal[];

beforeEach(() => {
  auth.clearSession();
  auth.setRefreshHandler(null);
  configureApi({apiUrl: 'https://fixture.invalid'});
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('/cfg/accounts/profile/')) {
      const id = Number(auth.getSnapshot().principalId ?? '7');
      const user = {id,email:'fixture@example.invalid',first_name:'Fixture',last_name:null,full_name:'Fixture',initials:'F',display_username:'fixture',company:null,phone:null,position:null,language:'en',timezone:null,avatar:null,is_staff:false,is_superuser:false,date_joined:'2026-01-01T00:00:00+00:00',last_login:null,unanswered_messages_count:0,api_key:null};
      return new Response(JSON.stringify(user),{headers:{'content-type':'application/json'}});
    }
    blockedFetch++;
    throw Error('fixture network denied');
  }));
  calls=[]; clients=new Set(); observations=[]; blockedFetch=0; active=undefined; mutate=undefined;
  deny=false;fail=false;hold=false;late=deferred<string>();routeMounts=0;authShellMounts=0;signals=[];
  el=document.createElement('div');document.body.appendChild(el);root=createRoot(el);
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  for (const c of clients) { await c.cancelQueries(); c.clear(); }
  auth.clearSession();auth.setRefreshHandler(null);vi.unstubAllGlobals();el.remove();
});

function Probe({ second = false }: { second?: boolean }) {
  const session=useSession();
  const client=useQueryClient();
  clients.add(client);active=client;
  useEffect(() => { routeMounts++; }, []);
  const result=useQuery({queryKey:key,enabled:session.isAuthenticated,retry:false,
    queryFn:async ({signal}) => {
      const id=auth.getSnapshot().principalId;
      calls.push(id ?? 'guest');
      if(deny) throw Object.assign(Error('denied'),{status:403});
      if(fail) throw Object.assign(Error('offline'),{status:503});
      if(hold) { signals.push(signal);return late.promise; }
      return 'principal-'+id;
    }});
  const mutation=useMutation({
    mutationFn: () => late.promise,
    // A captured raw callback is not an authorization guard. It may still
    // write a retired client; it must never reach the current client's data.
    onSuccess: data => {client.setQueryData(key,data);},
  });
  if(!second) mutate=()=>mutation.mutate();
  const denied=result.isError && [401,403].includes((result.error as {status?:number})?.status ?? 0);
  const visible=session.isAuthenticated && !denied ? result.data : undefined;
  observations.push({version:session.sessionVersion,data:result.data,principal:session.principalId,denied,visible});
  return <span data-fixture={second?'second':'first'}>{visible??'hidden'}</span>;
}
function AuthShell({ scope='session', route='one', concurrent=false, signIn=false }:{
  scope?: 'app'|'session'; route?:string; concurrent?:boolean; signIn?:boolean;
}) {
  useEffect(()=>{authShellMounts++;},[]);
  return <AppQueryProvider queryScope={scope}>
    {signIn?<SignInFlow/>:<><Probe key={route}/>{concurrent&&<Probe second/>}</>}
  </AppQueryProvider>;
}
let setSuccess: ((s:string)=>void)|undefined;
function SignInFlow() {
  const [state,setState]=useState('OTP');
  setSuccess=setState;
  return <span>{state}</span>;
}
function view(props:React.ComponentProps<typeof AuthShell>={}, strict=false) {
  const tree=<AuthProvider config={{apiUrl:'https://fixture.invalid'}}><AuthShell {...props}/></AuthProvider>;
  return strict?<StrictMode>{tree}</StrictMode>:tree;
}
const text=()=>el.querySelector('[data-fixture="first"]')?.textContent;
async function mount(props:React.ComponentProps<typeof AuthShell>={},strict=false) {
  await act(async()=>{auth.setSession(pair(7,'initial'));root.render(view(props,strict));});
  await until(()=>text()==='principal-7');
}
async function switchTo(id:number,nonce:string,newSession=false) {
  await act(async()=>{auth.setSession(pair(id,nonce),newSession?{newSession:true}:undefined);});
}
describe('owned session query scope with the real auth provider',()=>{
  it('preserves default freshness, concurrent dedup and warm navigation, retires A before B content',async()=>{
    await mount({concurrent:true});
    const a=active!,v=auth.getSnapshot().sessionVersion;
    expect(a.getDefaultOptions().queries?.staleTime).toBe(QUERY_STALE_TIME_MS);
    expect(calls).toEqual(['7']);
    await act(async()=>root.render(view({route:'two',concurrent:true})));
    expect(calls).toEqual(['7']);expect(active).toBe(a);
    auth.setRefreshHandler(async()=>pair(7,'rotated'));
    await act(async()=>{await auth.refreshNow();});
    expect(auth.getSnapshot().sessionVersion).toBe(v);expect(active).toBe(a);expect(calls).toEqual(['7']);
    const from=observations.length;
    await switchTo(8,'B');await until(()=>text()==='principal-8');
    expect(active).not.toBe(a);expect(a.getQueryData(key)).toBeUndefined();
    expect(observations.slice(from).filter(o=>o.principal==='8').every(o=>o.data!=='principal-7')).toBe(true);
    expect(calls).toEqual(['7','8']);expect(authShellMounts).toBe(1);
    expect(blockedFetch).toBe(0);
  });
  it('retires the cache on explicit same-principal admission and logout/relogin',async()=>{
    await mount();
    const a=active!;
    await switchTo(7,'new-login',true);await until(()=>calls.length===2&&text()==='principal-7');
    expect(active).not.toBe(a);expect(a.getQueryData(key)).toBeUndefined();
    const next=active!;
    await act(async()=>auth.clearSession());
    expect(text()).toBe('hidden');expect(next.getQueryData(key)).toBeUndefined();
    await switchTo(7,'relogin',true);await until(()=>text()==='principal-7');
    expect(calls).toEqual(['7','7','7']);expect(authShellMounts).toBe(1);
  });
  it('does not leak an old pending query even when the transport ignores its abort',async()=>{
    await mount();
    const a=active!;hold=true;
    await act(async()=>{void a.invalidateQueries({queryKey:key,exact:true});});
    await until(()=>signals.length===1);
    hold=false;await switchTo(8,'B');await until(()=>text()==='principal-8');
    expect(signals[0]?.aborted).toBe(true);
    await act(async()=>{late.resolve('old-query');await sleep(20);});
    expect(active?.getQueryData(key)).toBe('principal-8');expect(a.getQueryData(key)).toBeUndefined();
  });
  it.each(['paused', 'retry'])('blocks generated writes from a retired client after %s', async mode => {
    await mount();
    const owner = active!;
    const gate = deferred<void>();
    const entered = deferred<void>();
    const original = globalThis.fetch;
    let writes = 0;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method !== 'PUT') return original(input, init);
      writes++;
      return new Response('{}', { status: 503 });
    });
    const options = getCfgAccountsProfilePartialUpdateMutationOptions({ mutation: {
      onMutate: async () => {
        if (mode === 'paused') { entered.resolve(); await gate.promise; }
      },
      retry: count => {
        if (mode !== 'retry' || count !== 0) return false;
        entered.resolve();
        return true;
      },
      retryDelay: 100,
    } });
    const mutation = owner.getMutationCache().build(owner, options);
    const result = mutation.execute({ data: { first_name: 'Fixture' } }).catch(error => error);
    await entered.promise;
    await switchTo(8, 'replacement');
    gate.resolve();
    expect(await result).toMatchObject({ name: 'AbortError' });
    expect(writes).toBe(mode === 'paused' ? 0 : 1);
  });

  it('keeps a late raw mutation callback on its captured retired client',async()=>{
    await mount();
    const a=active!;
    await act(async()=>{mutate?.();await sleep(5);});
    await switchTo(8,'B');await until(()=>text()==='principal-8');
    await act(async()=>{late.resolve('old-mutation');await sleep(20);});
    expect(active).not.toBe(a);expect(active?.getQueryData(key)).toBe('principal-8');
    // Explicitly demonstrate the remaining caller-owned obligation.
    expect(a.getQueryData(key)).toBe('old-mutation');
  });
  it('supports the explicit denial facade and preserves safe stale 503',async()=>{
    await mount();const c=active!;
    fail=true;await act(async()=>{await c.invalidateQueries({queryKey:key,exact:true});});
    await until(()=>c.getQueryState(key)?.status==='error');
    expect(text()).toBe('principal-7');
    fail=false;deny=true;await act(async()=>{await c.invalidateQueries({queryKey:key,exact:true});});
    await until(()=>(c.getQueryState(key)?.error as {status?:number})?.status===403 && text()==='hidden');
    const deniedRenders=observations.filter(o=>o.denied);
    expect(deniedRenders.length).toBeGreaterThan(0);
    expect(deniedRenders.every(o=>o.visible===undefined)).toBe(true);
    expect(c.getQueryData(key)).toBe('principal-7');
    await act(async()=>{await c.cancelQueries({queryKey:key,exact:true});c.removeQueries({queryKey:key,exact:true});});
    expect(c.getQueryData(key)).toBeUndefined();
  });
  it.each(['app','session'] as const)('keeps the current %s client through StrictMode effect replay and warm navigation',async(scope)=>{
    await mount({scope,concurrent:true},true);
    const c=active!;
    // Reading AbortSignal lets TanStack cancel the in-flight request when
    // StrictMode temporarily unsubscribes every observer. Its ordinary
    // app-scope control has the same aborted/replayed initial request.
    // Do not disable cancellation to claim one development-mode GET.
    expect(calls).toEqual(['7','7']);expect(c.getQueryData(key)).toBe('principal-7');
    expect(c.getQueryCache().findAll()).toHaveLength(1);
    await act(async()=>root.render(view({scope,route:'two',concurrent:true},true)));
    expect(active).toBe(c);expect(calls).toEqual(['7','7']);
    expect(c.getQueryData(key)).toBe('principal-7');
  });
  it('keeps app-scope sign-in UI state across successful admission and auth shell across route scope changes',async()=>{
    await act(async()=>root.render(view({scope:'app',signIn:true})));
    expect(el.textContent).toBe('OTP');
    await act(async()=>{setSuccess?.('Success');auth.setSession(pair(7,'signin'),{newSession:true});});
    expect(el.textContent).toBe('Success');expect(authShellMounts).toBe(1);
    await act(async()=>root.render(view({scope:'session'})));
    await until(()=>text()==='principal-7');expect(authShellMounts).toBe(1);
  });
});
describe('external client ownership',()=>{
  it.each(['supplied','outer'] as const)('refuses ambiguous session scope with %s cache',async(kind)=>{
    const external=new QueryClient();
    external.setQueryData(key,'owner-data');
    clients.add(external);
    let error:unknown;
    function Boundary({children}:{children:React.ReactNode}) {
      return <CaptureError onError={e=>{error=e;}}>{children}</CaptureError>;
    }
    const protectedTree=<AppQueryProvider queryScope="session" queryClient={kind==='supplied'?external:undefined}><span>unsafe</span></AppQueryProvider>;
    const tree=kind==='outer'?<QueryClientProvider client={external}>{protectedTree}</QueryClientProvider>:protectedTree;
    await act(async()=>root.render(<AuthProvider><Boundary>{tree}</Boundary></AuthProvider>));
    expect(error).toMatchObject({message:expect.stringContaining('requires an owned QueryClient')});
    expect(el.textContent).toBe('refused');expect(external.getQueryData(key)).toBe('owner-data');
  });
});
class CaptureError extends React.Component<{children:React.ReactNode;onError:(e:unknown)=>void},{error:boolean}> {
  state={error:false};
  static getDerivedStateFromError(){return {error:true};}
  componentDidCatch(error:Error){this.props.onError(error);}
  render(){return this.state.error?<span>refused</span>:this.props.children;}
}
