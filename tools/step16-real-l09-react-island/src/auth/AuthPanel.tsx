import {authoredCopy} from '../shell/discovery-locale.js';
import {learnableLessonIds} from '../learning/released-lessons.js';
import {lessonTitle} from '../learning/lesson-titles.js';
import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Button,Card,Heading,InlineFeedback,Text,SelectField} from '../../../../design-system/react/index';
import '../../../../design-system/react/atoms.css';
import '../../../../design-system/react/components.css';
import {checkInviteAccess,safeInviteErrorCode} from '../sync/invite-access.js';
import {authClient,neonInviteSessionPort} from './neon-client.js';
import {recoverInviteAccess} from './auth-recovery.js';
import {AUTH_ORIGIN,NEON_DATA_API_URL,IS_GITHUB_STAGING,IS_INTEGRATED_LI_APP} from './config.js';
import {classifyOAuthReturn,type OAuthReturnCode} from './oauth-return.js';
import {rememberOfflineInvite,recentOfflineOwner,forgetOfflineInvite} from './offline-local.js';
import {deferAuthScreen} from './auth-display.js';
import {RlsQaPanel} from './RlsQaPanel.js';
import {SyncQaPanel} from './SyncQaPanel.js';
import {VaultSettings} from './VaultSettings.js';
import {clearCurrentVault,currentVault} from '../sync/e2ee-cloud.js';
const E2EE_PILOT=import.meta.env.VITE_LI_E2EE_PILOT==='1';
import {prepareLearnerAccount,startLearnerSync,journalCloudConsent,changeJournalCloudConsent,
 listPrivateConflicts,resolvePrivateConflict,downloadLearnerAccountBackup,restoreLearnerLocalBackup,deleteLearnerLesson,type PrivateConflictChoice,type SyncReport} from './learner-sync.js';

type Locale='vi'|'en';
type Access='checking'|'granted'|'offline'|'denied'|'error';
function AccountBackupDownload({accountId,locale}:{accountId:string;locale:Locale}){
 const [state,setState]=useState<'idle'|'loading'|'requested'|'error'>('idle');
 const [restore,setRestore]=useState<Awaited<ReturnType<typeof restoreLearnerLocalBackup>>|null>(null);
 const [restoreState,setRestoreState]=useState<'idle'|'loading'|'error'>('idle');
 const input=useRef<HTMLInputElement>(null);
 const [selectedLesson,setSelectedLesson]=useState('');
 const [deleteState,setDeleteState]=useState<'idle'|'loading'|'queued'|'already-deleted'|'error'>('idle');
 const vi=locale==='vi';
 async function deleteLesson(){
  if(!selectedLesson||deleteState==='loading')return;
  const name=lessonTitle(selectedLesson,locale,selectedLesson);
  if(!window.confirm(vi?'Xóa toàn bộ bài làm và lịch sử làm bài của '+name+'? Không thể hoàn tác; các bài khác, lịch ôn độc lập, Bút Ký và Nhật Ký giữ nguyên.':'Delete all saved attempts and attempt history for '+name+'? This cannot be undone. Other lessons, separate reviews, notes and Journal stay unchanged.'))return;
  setDeleteState('loading');
  try{setDeleteState(await deleteLearnerLesson(accountId,selectedLesson));}
  catch{setDeleteState('error');}
 }
 async function importLocal(file:File){
  setRestore(null);setRestoreState('loading');
  try{setRestore(await restoreLearnerLocalBackup(accountId,file));setRestoreState('idle');}
  catch{setRestoreState('error');}
 }
 async function download(){
  if(state==='loading')return;
  setState('loading');
  try{await downloadLearnerAccountBackup(accountId);setState('requested');}
  catch{setState('error');}
 }
 return <section aria-label={vi?'Xuất dữ liệu học':'Export learning records'}>
  <Heading level={4} role="titleSmall">{vi?'Bản sao dữ liệu học':'Learning records backup'}</Heading>
  <Text role="support">{vi?
   'Xuất bản ghi đồng bộ và dữ liệu học đã lưu trên máy: tiến độ, bản nháp, lịch ôn, lịch nhắc trong app, Nhật Ký và Check-in. Không gồm dữ liệu chỉ có trên cloud, khóa đăng nhập/mã hóa hay trạng thái đăng ký push. Tệp JSON không mã hóa, có thông tin riêng tư; hãy giữ an toàn.':
   'Export synced records and saved device data: progress, drafts, review schedules, in-app reminders, Journal and Check-ins. Excludes cloud-only data, login/encryption keys and push subscription state. The JSON is unencrypted and contains private information; keep it safe.'}</Text>
  <Button variant="secondary" loading={state==='loading'} onClick={()=>void download()}>
   {vi?'Xuất dữ liệu học (.json)':'Export learning data (.json)'}</Button>
  {state==='error'&&<InlineFeedback tone="error" message={vi?
   'Không xuất được dữ liệu. Kiểm tra tài khoản và thử lại.':'Could not export data. Check your account and retry.'}/>}
  {state==='requested'&&<InlineFeedback tone="info" message={vi?
   'Đã yêu cầu tải tệp. Kiểm tra mục Tệp đã tải về.':'Download requested. Check your downloaded files.'}/>}
  <Text role="support">{vi?
   'Chỉ thêm dữ liệu còn thiếu. Khi online, kiểm tra Neon trước khi đưa tiến độ và bản ghi học vào hàng đợi đồng bộ. Không ghi đè dữ liệu đang có, khôi phục dấu xóa hay thay đổi consent.':
   'Only add missing data. When online, check Neon before queuing progress and learning records for sync. Never overwrite existing data, restore deleted records or change consent.'}</Text>
  <Button variant="secondary" disabled={restoreState==='loading'||state==='loading'} onClick={()=>input.current?.click()}>
   {vi?'Khôi phục dữ liệu học (.json)':'Restore learning data (.json)'}</Button>
  <input ref={input} type="file" accept=".json,application/json" hidden
   onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(file)void importLocal(file);}}/>
  {restoreState==='loading'&&<InlineFeedback tone="loading" message={vi?'Đang kiểm tra và khôi phục…':'Checking and restoring…'}/>}
  {restoreState==='error'&&<InlineFeedback tone="error" message={vi?
   'Không hoàn tất khôi phục. Kiểm tra đúng tài khoản, tệp JSON và dữ liệu trên máy rồi thử lại.':
   'Restore did not complete. Check the account, JSON file and device data before retrying.'}/>}
  {restore&&<InlineFeedback tone="info" message={vi?
   'Trên máy: đã thêm '+restore.restored+', bỏ qua '+restore.skipped+'.':
   'On device: added '+restore.restored+', skipped '+restore.skipped+'.'}/>}
  {restore?.signed&&<InlineFeedback tone="info" message={vi?
   'Đồng bộ: '+restore.signed.queued+' bản ghi đang chờ gửi; '+restore.signed.skipped+' bản bỏ qua; '+restore.signed.unresolved+' bản chưa xử lý.':
   'Sync: '+restore.signed.queued+' records queued, '+restore.signed.skipped+' skipped, '+restore.signed.unresolved+' unresolved.'}/>}
  {restore&&restore.signedStatus!=='queued'&&<InlineFeedback tone="info" message={vi?
   'Chưa khôi phục phần đồng bộ. Giữ tệp và thử lại khi kết nối Neon và mở khóa dữ liệu (nếu có).':
   'Synced recovery did not complete. Keep the file and retry with Neon connected and the vault unlocked if applicable.'}/>}
  <Heading level={4} role="titleSmall">{vi?'Xóa bài làm đã lưu':'Delete saved lesson attempts'}</Heading>
  <Text role="support">{vi?'Chọn một bài để xóa bài làm và lịch sử làm bài trên máy, đồng thời gửi yêu cầu xóa tới Neon. Cần online và không có dữ liệu đang chờ đồng bộ. Không xóa tài khoản, ghi chú hay lịch ôn độc lập.':'Choose one lesson to remove its saved attempts and queue deletion on Neon. Requires an online session and no pending edits for that lesson. Does not delete the account, notes or separate review schedules.'}</Text>
  <SelectField label={vi?'Bài học':'Lesson'} value={selectedLesson}
   options={[{value:'',label:vi?'Chọn bài học':'Select a lesson'},...learnableLessonIds.map(id=>({value:id,label:lessonTitle(id,locale,id)}))]}
   disabled={deleteState==='loading'} onChange={value=>{setSelectedLesson(value);setDeleteState('idle');}}/>
  <Button variant="secondary" disabled={!selectedLesson||deleteState==='loading'||restoreState==='loading'||state==='loading'}
   onClick={()=>void deleteLesson()}>{vi?'Xóa bài làm':'Delete lesson attempts'}</Button>
  {deleteState==='loading'&&<InlineFeedback tone="loading" message={vi?'Đang kiểm tra phiên bản…':'Checking revision…'}/>}
  {deleteState==='queued'&&<InlineFeedback tone="info" message={vi?'Đã xóa bản sao trên máy và đưa yêu cầu xóa vào hàng đợi. Chưa xác nhận xóa trên Neon.':'Device copy removed and deletion queued. Neon deletion is not yet confirmed.'}/>}
  {deleteState==='already-deleted'&&<InlineFeedback tone="info" message={vi?'Neon đã có dấu xóa; bản sao trên máy đã được dọn.':'Neon already has a deletion marker; the device copy was cleared.'}/>}
  {deleteState==='error'&&<InlineFeedback tone="error" message={vi?'Chưa hoàn tất xóa. Kiểm tra kết nối, trạng thái đồng bộ và thử lại.':'Deletion did not complete. Check connection and sync status before retrying.'}/>}
 </section>;
}
const syncCopy={
 vi:{checking:'Đang kết nối tiến độ học với Neon…',saved:'Đã đồng bộ dữ liệu được phép lưu trên Neon.',empty:'Đã kết nối Neon. Tiến độ sẽ tự đồng bộ khi học.',queued:'Đã lưu, chờ đồng bộ với Neon.',offline:'Đang offline; tiến độ vẫn lưu trên máy và sẽ thử lại.',conflict:'Hai thiết bị có tiến độ khác nhau. Dữ liệu được giữ, chưa ghi đè.',error:'Chưa đồng bộ được với Neon; tiến độ vẫn lưu trên máy.'},
 en:{checking:'Connecting learning progress to Neon…',saved:'Permitted personal data synced to Neon.',empty:'Connected to Neon. Progress will sync while studying.',queued:'Saved, awaiting Neon sync.',offline:'Offline. Progress remains on device and will retry.',conflict:'Progress differs across devices. Both copies are preserved; nothing was overwritten.',error:'Cannot sync with Neon yet; device progress is preserved.'}
} as const;
const copy={
 vi:{
  heading:'Vào thư viện li.',tag:'Tài khoản học tập',
  intro:'Chỉ email được mời mới có thể vào li. Đăng nhập Google để học và đồng bộ tiến độ trên tài khoản.',
  google:'Tiếp tục với Google',logout:'Đăng xuất',busy:'Đang xử lý…',
  loading:'Đang kiểm tra phiên đăng nhập…',signed:'Đã đăng nhập với',
  checking:'Đang kiểm tra lời mời trên máy chủ…',retryAccess:'Thử xác minh lại',
  granted:'Email đã được mời. Quyền truy cập được xác minh.',
  offline:'Đang học offline. Quyền học trên máy có hiệu lực 7 ngày kể từ lần xác minh online gần nhất. Dữ liệu lưu trên máy và đồng bộ khi được xác minh lại.',
  offlineLocked:'Cần kết nối mạng để xác minh tài khoản và bật quyền học offline 7 ngày trên thiết bị này.',
  offlineLockFailed:'Chưa thể xác nhận đã khóa quyền offline trên máy. Kết nối mạng để đăng xuất an toàn.',
  lockOffline:'Khóa quyền mở offline trên máy này',
  lockedOffline:'Đã khóa chế độ offline. Kết nối mạng để xác minh hoặc đăng xuất Google.',
  denied:'Chưa xác minh được quyền truy cập của tài khoản Google này. Kiểm tra đúng email được mời rồi liên hệ chủ li. nếu vẫn bị chặn.',
  blocked:'Không thể xác minh quyền truy cập. App vẫn khóa để bảo vệ dữ liệu.',
  inviteErrorCode:'Mã kiểm tra an toàn (không chứa dữ liệu riêng tư):',
  error:'Không thể kết nối Google lúc này. Kiểm tra mạng rồi thử lại.',
  oauthFailed:'Đăng nhập Google chưa hoàn tất. Mã lỗi an toàn:',
  oauthLink:'Email này có thể đã tồn tại trong Neon nhưng chưa được xác minh để liên kết Google. Chưa có phiên đăng nhập; không tự cấp quyền.',
  oauthState:'Google xác thực không hoàn tất qua chuyển hướng. Có thể do cookie trình duyệt hoặc trạng thái OAuth không khớp.',
  oauthSignup:'Neon không cho phép tạo hoặc liên kết tài khoản trong lần đăng nhập này.',
  oauthSession:'Google đã quay về nhưng Neon chưa tạo hoặc khôi phục được phiên đăng nhập. Dữ liệu học vẫn được bảo vệ.',
  oauthGeneric:'Google trả về lỗi đăng nhập. Không có quyền truy cập nào được cấp.',
  leave:'Không thể đăng xuất. Kiểm tra kết nối rồi thử lại.',
  local:'Chỉ lưu trên thiết bị · Đồng bộ cloud vẫn khóa',
  l09Local:'Tiến độ học được lưu trên máy và đồng bộ theo tài khoản khi Neon kết nối thành công.',
  privacy:'Google đăng nhập không tự cấp quyền xem dữ liệu. Quyền mời và dữ liệu cá nhân được kiểm tra tại Neon bằng RLS.',
  switchEn:'English',switchVi:'Tiếng Việt'
 },
 en:{
  heading:'Welcome to li.',tag:'Learning account',
  intro:'Only invited Google accounts may enter li. Sign in to study and sync progress to your account.',
  google:'Continue with Google',logout:'Sign out',busy:'Working…',
  loading:'Checking your sign-in session…',signed:'Signed in as',
  checking:'Checking your invitation with the server…',retryAccess:'Verify again',
  granted:'Invitation confirmed. This account is authorized.',
  offline:'Learning offline. Device access lasts 7 days from the last online verification. Edits stay on this device and sync after revalidation.',
  offlineLocked:'Connect to verify your account and enable 7 days of offline learning on this device.',
  offlineLockFailed:'Could not confirm the device offline lock. Reconnect to sign out safely.',
  lockOffline:'Lock offline access on this device',
  lockedOffline:'Offline access locked. Reconnect to verify or sign out of Google.',
  denied:'This Google account is not authorized yet. Check the invited email and contact the owner if it should have access.',
  blocked:'Unable to verify invitation. App access remains locked to protect learner data.',
  inviteErrorCode:'Safe diagnostic code (contains no private data):',
  error:'Google sign-in is unavailable. Check the connection and try again.',
  oauthFailed:'Google sign-in did not finish. Safe error code:',
  oauthLink:'This email may match a pre-existing Neon account that cannot yet be linked to Google until its identity is verified. No session or invitation has been granted.',
  oauthState:'OAuth return state did not match. This can be caused by browser cookies or an interrupted redirect.',
  oauthSignup:'Neon refused to create or link this Google account in the current flow.',
  oauthSession:'Google returned, but Neon did not create or restore a sign-in session. Learner data remains protected.',
  oauthGeneric:'Google reported an authentication error. No app access was granted.',
  leave:'Sign-out failed. Check your connection and try again.',
  local:'Device-only storage · Cloud sync still disabled',
  l09Local:'Learning progress is saved locally and syncs to your account once Neon connects.',
  privacy:'Google authentication is not access approval. Neon RLS independently checks invitations and private data.',
  switchEn:'English',switchVi:'Tiếng Việt'
 }
} as const;

export function AuthPanel({onClose}:{onClose?:()=>void}={}){
 const language=window as Window&{
  liLanguage?:{get:()=>string;set:(locale:Locale)=>boolean}
 };
 const [locale,setLocale]=useState<Locale>(
  ()=>language.liLanguage?.get?.()==='en'?'en':'vi'
 );
 useEffect(()=>{
  const sync=()=>setLocale(language.liLanguage?.get?.()==='en'?'en':'vi');
  window.addEventListener('li:localechange',sync);
  return()=>window.removeEventListener('li:localechange',sync);
 },[]);
 const setLanguage=(next:Locale)=>{
  if(language.liLanguage?.set?.(next)!==true)setLocale(next);
 };
 const t=copy[locale];
 const stageLabel=IS_GITHUB_STAGING?'理 · li.':t.tag;
 const showDeveloperQa=IS_GITHUB_STAGING&&new URLSearchParams(window.location.search).get('qa')==='1';
 const {data:session,isPending,error,refetch}=authClient.useSession();
 const [busy,setBusy]=useState<'login'|'logout'|null>(null);
 const [feedback,setFeedback]=useState('');
 const [access,setAccess]=useState<Access>('checking');
 const [verifiedInvite,setVerifiedInvite]=useState<{uid:string;at:number}|null>(null);
 const [inviteError,setInviteError]=useState('');
 const [accessEpoch,setAccessEpoch]=useState(0);
 const [isOffline,setIsOffline]=useState(!navigator.onLine);
 const liveAccountId=session?.user?.id??null;
 // Offline continuity is scoped to the previously invited local owner, not a JWT.
 const offlineId=recentOfflineOwner(isOffline);
 const accountId=liveAccountId??offlineId;
 useEffect(()=>()=>clearCurrentVault(),[accountId]);
 const localOffline=isOffline&&Boolean(offlineId)&&accountId===offlineId;
 // A signed-in device may switch to its verified offline lease on the next
 // render. Do not briefly unmount its private UI while the offline effect runs.
 const offlineAccess=localOffline&&(access==='offline'||access==='granted');
 const [readyOwner,setReadyOwner]=useState<string|null>(null);
 const ownerReady=Boolean(accountId&&readyOwner===accountId);
 const onlineAccess=Boolean(liveAccountId&&verifiedInvite?.uid===liveAccountId&&access==='granted'&&!isOffline&&!isPending&&!error);
 const lastWake=useRef(0);
 const [syncStatus,setSyncStatus]=useState<SyncReport>('checking');
 const [journalChoice,setJournalChoice]=useState(false);
 const [journalBusy,setJournalBusy]=useState(false);
 const [journalError,setJournalError]=useState('');
 const [conflicts,setConflicts]=useState<PrivateConflictChoice[]>([]);
 const [resolving,setResolving]=useState(false);
 // Auth remains the sole session, conflict and sign-out owner.
 const [accountSettingsHost,setAccountSettingsHost]=useState<HTMLElement|null>(
  ()=>IS_INTEGRATED_LI_APP?document.getElementById('li-account-settings-host'):null);
 useEffect(()=>{
  if(!IS_INTEGRATED_LI_APP)return;
  const onHost=(event:Event)=>{
   const detail=(event as CustomEvent<{host:HTMLElement|null}>).detail;
   setAccountSettingsHost(detail?.host??null);
  };
  window.addEventListener('li:settings-account-host',onHost);
  return()=>window.removeEventListener('li:settings-account-host',onHost);
 },[]);
 useEffect(()=>{
  let cancelled=false;
  if(syncStatus!=='conflict'||!accountId||!ownerReady){setConflicts([]);return;}
  void listPrivateConflicts(accountId).then(x=>{if(!cancelled)setConflicts(x);})
   .catch(()=>{if(!cancelled)setConflicts([]);});
  return()=>{cancelled=true;};
 },[syncStatus,accountId,ownerReady]);
 useEffect(()=>{setJournalChoice(Boolean(accountId)&&journalCloudConsent(accountId||''));},[accountId]);
 useEffect(()=>{
  const onCloudData=(event:Event)=>{
   const detail=(event as CustomEvent<{accountId?:string;keys?:string[]}>).detail;
   if(detail?.accountId===accountId&&accountId&&
      detail.keys?.includes('li.sync.journal-cloud-consent.v1:'+accountId))
    setJournalChoice(journalCloudConsent(accountId));
  };
  window.addEventListener('li:personal-sync-applied',onCloudData);
  return()=>window.removeEventListener('li:personal-sync-applied',onCloudData);
 },[accountId]);
 // Privacy consent is a DATA setting, never an authentication control.
 // Same verified invited owner, same remote revocation/tombstone path.
 useEffect(()=>{
  // The consent port belongs to Auth, NOT the retired native checkbox.
  // React Settings must keep working when all old Settings markup is removed.
  const permitted=Boolean(IS_INTEGRATED_LI_APP&&accountId&&onlineAccess&&ownerReady);
  // One invited-account consent owner for both React and optional native
  // fallback. React calls set() directly; no hidden checkbox clicks.
  const description=journalError||(journalBusy?(locale==='en'?'Updating journal permission…':'Đang cập nhật quyền Nhật Ký…'):
   journalChoice?(locale==='en'?'Private Journal & Check-ins are enabled for cloud sync.':
    'Nhật Ký & Check-in đang được phép đồng bộ lên Neon.'):
   (locale==='en'?'Private by default: Journal and Check-ins stay on this device.':
    'Mặc định riêng tư: Nhật Ký & Check-in chỉ lưu trên thiết bị.'));
  const port={
   getView:()=>({visible:permitted,checked:permitted&&journalChoice,
    disabled:!permitted||journalBusy,description:permitted?description:''}),
   set:(enabled:boolean)=>{if(permitted&&!journalBusy)void toggleJournalCloud(enabled);}
  };
  const owner=window as Window & {liJournalCloudConsent?:typeof port};
  owner.liJournalCloudConsent=port;
  window.dispatchEvent(new Event('li:journal-cloud-view-changed'));
  // Keep the legacy fallback synchronized only if its markup exists.
  // Missing native nodes must never disable the React privacy control.
  const card=document.getElementById('li-journal-cloud-settings');
  const checkbox=document.getElementById('li-journal-cloud-toggle') as HTMLInputElement|null;
  const detail=document.getElementById('li-journal-cloud-description');
  if(card)card.hidden=!permitted;
  if(checkbox){
   checkbox.disabled=!permitted||journalBusy;
   checkbox.checked=permitted&&journalChoice;
  }
  if(detail&&permitted)detail.textContent=description;
  const onChange=()=>port.set(Boolean(checkbox?.checked));
  checkbox?.addEventListener('change',onChange);
  return()=>{
   checkbox?.removeEventListener('change',onChange);
   if(owner.liJournalCloudConsent===port)delete owner.liJournalCloudConsent;
  };
 },[accountId,access,onlineAccess,ownerReady,journalChoice,journalBusy,journalError,locale]);

 // Local data must belong to the verified account before any private UI mounts.
 useEffect(()=>{
  if(!accountId||!(onlineAccess||offlineAccess)){
   setReadyOwner(null);return;
  }
  try{
   if(prepareLearnerAccount(accountId)){window.location.reload();return;}
   setReadyOwner(accountId);
  }catch{setReadyOwner(null);setSyncStatus('error');setAccess('error');}
 },[accountId,onlineAccess,offlineAccess]);
 useEffect(()=>{
  if(!document.getElementById('li-staging-auth-root'))return;
  const permitted=Boolean(accountId)&&ownerReady&&(onlineAccess||offlineAccess);
  document.documentElement.classList.toggle('li-auth-verified',Boolean(permitted));
  // Focus/pageshow/online revalidation locks private UI but is NOT logout.
  // Preserve the active Catalog/lesson URL until invite verification resolves.
  const transient=!permitted&&(isPending||access==='checking'||
   Boolean(error)||access==='error'||
   // Access may be granted one React effect before ownerReady catches up.
   // During this same-account hydration gap, private UI stays locked,
   // but the Catalog/lesson route must not be mistaken for a real logout.
   (Boolean(accountId)&&!ownerReady&&
    (access==='granted'||access==='offline')));
  window.dispatchEvent(new CustomEvent('li:auth-verified-changed',{
   detail:{verified:Boolean(permitted),transient,accountId:accountId||null}
  }));
  return()=>{document.documentElement.classList.remove('li-auth-verified');};
 },[accountId,isPending,error,access,ownerReady,isOffline,localOffline,offlineAccess,onlineAccess]);
 // A signed-out/denied visitor can see the real Auth screen only after the
 // session check settles; never reveal a static Home during auth bootstrap.
 useEffect(()=>{
  if(!IS_INTEGRATED_LI_APP||(localOffline&&access!=='error')||(!isOffline&&isPending))return;
  if(isOffline||!accountId||Boolean(error)||access==='denied'||access==='error')
   window.dispatchEvent(new Event('li:auth-startup-settled'));
 },[isPending,accountId,error,access,localOffline,isOffline]);
 // Record only the actual successful online invite-check timestamp. Merely
 // reopening, reconnecting, or rerendering cannot extend an old grant.
 useEffect(()=>{
  if(IS_INTEGRATED_LI_APP&&!isOffline&&navigator.onLine&&!isPending&&!error&&ownerReady&&
     liveAccountId&&access==='granted'&&verifiedInvite?.uid===liveAccountId)
   rememberOfflineInvite(liveAccountId,verifiedInvite.at);
 },[isOffline,isPending,error,ownerReady,liveAccountId,access,verifiedInvite]);
 // Existing Dexie outbox captures offline edits without server writes.
 useEffect(()=>{
  if(!IS_INTEGRATED_LI_APP||!ownerReady||!accountId||
    !(onlineAccess||offlineAccess))return;
  setSyncStatus('checking');
  return startLearnerSync(accountId,value=>{
   setSyncStatus(value);
   window.dispatchEvent(new CustomEvent('li:learning-sync-report',{detail:{accountId,report:value}}));
   const status=document.getElementById('li-cloud-status');
   if(status)status.textContent=syncCopy[document.documentElement.lang==='en'?'en':'vi'][value];
  });
 },[accountId,ownerReady,access,isOffline,localOffline,offlineAccess,onlineAccess]);
 const oauthReturn=classifyOAuthReturn(window.location.search,Boolean(accountId),isPending);
 const oauthMessage=(code:OAuthReturnCode)=>code==='account_not_linked'?t.oauthLink:
  code==='state_mismatch'||code==='state_security_mismatch'||code==='no_callback_url'||code==='invalid_callback_request'?t.oauthState:
  code==='signup_disabled'||code==='unable_to_create_user'?t.oauthSignup:
  code==='unable_to_create_session'?t.oauthSession:t.oauthGeneric;

 // Recheck remote membership whenever an account returns to the app or the
 // network resumes. A revoked account must never keep a stale approved UI.
 useEffect(()=>{
  const refresh=()=>{
   // iOS Home Screen and Safari can wake without online/visibility events.
   if(document.visibilityState!=='visible')return;
   const online=navigator.onLine;
   setIsOffline(!online);
   // Coalesce iOS focus/pageshow/visibility events in one wake.
   const now=Date.now();
   if(online&&now-lastWake.current<1200)return;
   lastWake.current=now;
   // For a known user, the entry gate itself requests a fresh managed session.
   // Avoid competing SDK session renewal requests when resuming.
   if(online&&(!liveAccountId||error))void refetch();
   setAccessEpoch(epoch=>epoch+1);
  };
  const network=()=>{
   const online=navigator.onLine;
   setIsOffline(!online);
   // A stale/missing SDK identity still needs recovery; known identities are
   // verified by the direct fresh-session gate before starting cloud sync.
   if(online&&(!liveAccountId||error))void refetch();
   setAccessEpoch(epoch=>epoch+1);
  };
  const storageChanged=(event:StorageEvent)=>{
   // An online tab verifies its own session; do not start an invite-check / grant-write loop across tabs.
   if(!navigator.onLine&&(event.key===null||event.key==='li.offline.device-invite.v3'||event.key==='li.sync.local-owner.v1'))
    setAccessEpoch(epoch=>epoch+1);
  };
  window.addEventListener('storage',storageChanged);
  window.addEventListener('focus',refresh);
  window.addEventListener('pageshow',refresh);
  window.addEventListener('online',network);
  window.addEventListener('offline',network);
  window.addEventListener('li:auth-recheck',refresh);
  document.addEventListener('visibilitychange',refresh);
  const expiry=setInterval(()=>{if(!navigator.onLine)setAccessEpoch(epoch=>epoch+1);},60000);
  return()=>{
   clearInterval(expiry);
   window.removeEventListener('storage',storageChanged);
   window.removeEventListener('focus',refresh);
   window.removeEventListener('pageshow',refresh);
   window.removeEventListener('online',network);
   window.removeEventListener('offline',network);
   window.removeEventListener('li:auth-recheck',refresh);
   document.removeEventListener('visibilitychange',refresh);
  };
 },[isPending,liveAccountId,Boolean(error),refetch]);

 useEffect(()=>{
  let disposed=false;
  // A repeated offline focus/expiry check must NOT unmount an unfinished lesson.
  if(isOffline){
   setAccess(localOffline?'offline':'error');
   return()=>{disposed=true;};
  }
  setAccess('checking');
  setVerifiedInvite(null);
  setInviteError('');
  if(isPending)return()=>{disposed=true;};
  if(!liveAccountId){
   if(!error)forgetOfflineInvite(); // Completed online sign-out or no session.
   setAccess('error');
   return()=>{disposed=true;};
  }
  // A detected account switch must not leave the prior owner's offline grant.
  try{if(localStorage.getItem('li.sync.local-owner.v1')!==liveAccountId)forgetOfflineInvite();}catch{/* owner preparation fails closed */}
  // A session is never an invitation. The RPC reads the verified identity in
  // neon_auth.user; its table RLS also independently denies all uninvited users.
  void (async()=>{
   try{
    // The server-backed invitation RPC verifies session↔JWT subject itself.
    // This auth-only pilot NEVER constructs a learner Data API adapter.
    const allowed=await recoverInviteAccess(
     ()=>checkInviteAccess(NEON_DATA_API_URL,neonInviteSessionPort,undefined,liveAccountId),
     ()=>!disposed&&navigator.onLine,
     undefined,undefined,()=>{forgetOfflineInvite();}
    );
    if(!disposed){
     if(!allowed)forgetOfflineInvite(); // Revocation or explicit denial.
     setVerifiedInvite(allowed&&navigator.onLine?{uid:liveAccountId,at:Date.now()}:null);
     setAccess(allowed?'granted':'denied');
    }
   }catch(problem){
    if(!disposed){
     setInviteError(safeInviteErrorCode(problem));
     setAccess('error'); // Fail closed; NEVER infer access from email in React.
    }
   }
  })();
  return()=>{disposed=true;};
 },[liveAccountId,isOffline,isPending,Boolean(error),localOffline,accessEpoch]);

 async function toggleJournalCloud(enabled:boolean){
  if(!accountId||access!=='granted'||!ownerReady||journalBusy)return;
  setJournalBusy(true);setJournalError('');
  try{
   await changeJournalCloudConsent(accountId,enabled);
   setJournalChoice(enabled);
  }catch{
   setJournalError(locale==='vi'?'Chưa cập nhật được quyền đồng bộ Nhật Ký. Hãy thử lại.':
    'Could not update your journal sync permission. Try again.');
  }finally{setJournalBusy(false);}
 }
 async function decideConflict(c:PrivateConflictChoice,choice:'keep-local'|'use-remote'){
  if(!accountId||access!=='granted'||resolving)return;
  setResolving(true);setFeedback('');
  try{
   await resolvePrivateConflict(accountId,c.itemType,c.itemId,choice);
   setConflicts(list=>list.filter(x=>!(x.itemType===c.itemType&&x.itemId===c.itemId)));
   setSyncStatus('checking');
  }catch{
   setFeedback(locale==='vi'?'Chưa giải quyết được khác biệt. Hai bản vẫn được giữ lại.':
    'Could not resolve the difference. Both versions remain protected.');
  }finally{setResolving(false);}
 }
 async function retryAccess(){
  if(busy||!navigator.onLine)return;
  setFeedback('');setAccess('checking');setVerifiedInvite(null);
  if(!liveAccountId||error){try{await refetch();}catch{/* effect reports actual failure */}}
  setAccessEpoch(epoch=>epoch+1);
 }
 async function signInGoogle(){
  if(busy)return;
  setBusy('login');setFeedback('');
  try{
   if(window.location.origin!==AUTH_ORIGIN)throw Error('UNTRUSTED_ORIGIN');
   // Only the exact trusted origin and current research path; never accept an
   // external redirect from query params or a user-entered email.
   const safePath=AUTH_ORIGIN+window.location.pathname;
   const callbackURL=safePath+'?pilot=auth&oauth=returned';
   const errorCallbackURL=safePath+'?pilot=auth&oauth=failed';
   const result=await authClient.signIn.social({provider:'google',callbackURL,errorCallbackURL});
   if(result.error)throw Error('GOOGLE_SIGN_IN_FAILED');
  }catch{setFeedback(t.error);}
  finally{setBusy(null);}
 }
 async function signOut(){
  if(busy)return;
  if(isOffline){
   clearCurrentVault();setVerifiedInvite(null);
   const locked=forgetOfflineInvite();setAccess('error');setFeedback(locked?t.lockedOffline:t.offlineLockFailed);
   return;
  }
  setBusy('logout');setFeedback('');
  try{
   const result=await authClient.signOut();
   if(result.error)throw Error('SIGN_OUT_FAILED');
   clearCurrentVault();setVerifiedInvite(null);forgetOfflineInvite();
   setAccess('checking');
   await refetch();
  }catch{setFeedback(t.leave);}
  finally{setBusy(null);}
 }
 const showApp=Boolean(IS_INTEGRATED_LI_APP&&accountId&&ownerReady&&(onlineAccess||offlineAccess));
 // A managed session or signed invite may be restoring after refresh/focus.
 // The neutral boot cover stays visible; rendering Auth here causes a login flash.
 // Real signed-out/denied/error states still render the actual sign-in gate.
 const deferSignIn=deferAuthScreen(IS_INTEGRATED_LI_APP,isPending&&!isOffline,localOffline,
  accountId,access,ownerReady);
 const settingsControls=<section className="li-auth-settings" aria-label={locale==='vi'?'Tài khoản và đồng bộ':'Account and sync'}>
  <div className="li-auth-settings-identity">
   <Text role="support">{localOffline?
    (locale==='vi'?'Bản học trên máy này':'This device’s learning copy'):t.signed}</Text>
   <strong>{localOffline?'li.':session?.user?.email}</strong>
  </div>
  <Text role="support" className="li-auth-settings-access" data-access={access}>
   {access==='granted'?t.granted:t.offline}
  </Text>
  <Text role="support" className="li-auth-settings-sync" aria-live="polite">
   {E2EE_PILOT&&accountId&&!currentVault(accountId)?
    (locale==='vi'?'Đồng bộ cloud đang khóa. Mở Quyền riêng tư · E2EE để tiếp tục.':
     'Cloud sync locked. Open Privacy · E2EE to continue.'):
    access==='offline'?syncCopy[locale].offline:syncCopy[locale][syncStatus]}
  </Text>
  {access==='granted'&&syncStatus==='conflict'&&<section className="li-auth-settings-conflicts"
   aria-label={locale==='vi'?'Khác biệt giữa các thiết bị':'Device conflicts'}>
   <Heading level={4} role="titleSmall">{locale==='vi'?'Có dữ liệu khác nhau trên hai thiết bị':'Two versions differ'}</Heading>
   <Text role="support">{locale==='vi'?
    'Không tự ghi đè ghi chép. Chọn bản muốn giữ cho từng mục; bản còn lại sẽ được thay thế sau khi đồng bộ.':
    'No silent overwrite. Choose which version to keep for each item; the other version is replaced after syncing.'}</Text>
   {conflicts.map(c=><div className="li-auth-settings-conflict" key={c.itemType+':'+c.itemId}>
    <strong>{locale==='en'?authoredCopy(c.label):c.label}</strong>
    <div className="li-auth-settings-conflict-actions">
     <Button variant="secondary" disabled={resolving} onClick={()=>void decideConflict(c,'keep-local')}>
      {locale==='vi'?'Giữ bản trên máy này':'Keep this device'}</Button>
     <Button variant="secondary" disabled={resolving} onClick={()=>void decideConflict(c,'use-remote')}>
      {locale==='vi'?'Dùng bản trên Neon':'Use Neon version'}</Button>
    </div>
   </div>)}
  </section>}
  {accountId&&ownerReady&&<AccountBackupDownload key={accountId} accountId={accountId} locale={locale}/>}
  {E2EE_PILOT&&accountId&&<VaultSettings accountId={accountId} locale={locale} online={!isOffline}/>}
  {feedback&&<p className="li-auth-settings-error" role="alert">{feedback}</p>}
  {showDeveloperQa&&accountId&&access==='granted'&&<>
   <RlsQaPanel uid={accountId} granted/><SyncQaPanel uid={accountId} locale={locale}/>
  </>}
  <div className="li-auth-settings-actions">
   <Button variant="secondary" onClick={()=>void signOut()} disabled={busy!==null}>
    {busy?t.busy:localOffline?t.lockOffline:t.logout}
   </Button>
  </div>
 </section>;
 return <>
  {showApp&&accountSettingsHost&&createPortal(settingsControls,accountSettingsHost)}
  {!showApp&&!deferSignIn&&<main className="auth-pilot">
  <header className="auth-header">
   <div><Text role="support" className="auth-tag">{stageLabel}</Text>
    <Heading level={1} role="headline" className="auth-title">{t.heading}</Heading></div>
   <div className="auth-lang" aria-label="Language">
    <Button variant={locale==='vi'?'primary':'secondary'} aria-pressed={locale==='vi'}
     onClick={()=>setLanguage('vi')}>{t.switchVi}</Button>
    <Button variant={locale==='en'?'primary':'secondary'} aria-pressed={locale==='en'}
     onClick={()=>setLanguage('en')}>{t.switchEn}</Button>
   </div>
  </header>
  <Card variant="raised" className="auth-card" aria-busy={busy!==null||(Boolean(accountId)&&access==='checking')}>
   <Text role="body">{t.intro}</Text>
   {isPending&&!isOffline&&!localOffline&&<p role="status">{t.loading}</p>}
   {isOffline&&!localOffline&&<p role="alert">{t.offlineLocked}</p>}
   {!isOffline&&error&&!localOffline&&<p role="alert">{t.error}</p>}
   {!isOffline&&!isPending&&(access==='denied'||access==='error'||Boolean(error))&&<Button variant="secondary" onClick={()=>void retryAccess()} disabled={busy!==null}>{t.retryAccess}</Button>}
   {(!isOffline&&!isPending&&!error||localOffline)&&(accountId?
    <div className="auth-account" key={accountId}>
     <p className="auth-session-identity">
      <span>{localOffline?(locale==='vi'?'Bản học trên máy này':'This device’s learning copy'):t.signed}</span>
      <strong>{localOffline?'li.':session?.user?.email}</strong>
     </p>
     {onClose&&(access==='granted'||access==='offline')&&<Button variant="primary" onClick={onClose}>{locale==='vi'?'Vào thư viện':'Return to library'}</Button>}
     <p className="auth-access-state" data-access={access} role={access==='denied'||access==='error'?'alert':'status'}>
      {access==='checking'?t.checking:access==='granted'?t.granted:
       access==='offline'?t.offline:access==='denied'?t.denied:t.blocked}
     </p>
     {(access==='error'||access==='denied')&&<p className="auth-error" role="status" data-invite-error-code={access==='denied'?'INV-RPC-DENIED':inviteError}>{t.inviteErrorCode} <strong>{access==='denied'?'INV-RPC-DENIED':inviteError||'INV-UNKNOWN'}</strong></p>}
     {access==='granted'&&syncStatus==='conflict'&&<section className="auth-conflicts"
      aria-label={locale==='vi'?'Khác biệt giữa các thiết bị':'Device conflicts'}>
      <p><strong>{locale==='vi'?'Có dữ liệu khác nhau trên hai thiết bị':'Two versions differ'}</strong></p>
      <p>{locale==='vi'?
       'Không tự ghi đè ghi chép. Chọn bản muốn giữ cho từng mục; bản còn lại sẽ được thay thế sau khi đồng bộ.':
       'No silent overwrite. Choose which version to keep for each item; the other version is replaced after syncing.'}</p>
      {conflicts.map(c=><div className="auth-conflict-item" key={c.itemType+':'+c.itemId}>
       <p>{locale==='en'?authoredCopy(c.label):c.label}</p>
       <Button variant="secondary" disabled={resolving}
        onClick={()=>void decideConflict(c,'keep-local')}>{locale==='vi'?'Giữ bản trên máy này':'Keep this device'}</Button>
       <Button variant="secondary" disabled={resolving}
        onClick={()=>void decideConflict(c,'use-remote')}>{locale==='vi'?'Dùng bản trên Neon':'Use Neon version'}</Button>
      </div>)}
     </section>}
     <Button variant="secondary" onClick={()=>void signOut()} disabled={busy!==null}>
      {busy?t.busy:localOffline?t.lockOffline:t.logout}
     </Button>
    </div>:
    <div className="auth-sign-in">
     <Button variant="primary" onClick={()=>void signInGoogle()} disabled={busy!==null}>
      {busy?t.busy:t.google}
     </Button>
    </div>
   )}
   {!accountId&&oauthReturn&&<p className="auth-error" role="alert" data-oauth-return={oauthReturn.kind}>
    {oauthReturn.kind==='oauth-error'?<>{t.oauthFailed} <strong>{oauthReturn.code}</strong>. {oauthMessage(oauthReturn.code)}</>:t.oauthSession}
   </p>}
   {feedback&&<p className="auth-error" role="alert">{feedback}</p>}
   {showDeveloperQa&&accountId&&(access==='granted'||access==='denied')&&
    <RlsQaPanel uid={accountId} granted={access==='granted'}/>}
   {showDeveloperQa&&accountId&&access==='granted'&&
    <SyncQaPanel uid={accountId} locale={locale}/>}
   <p className="auth-local auth-sync-state" role="status">{access==='offline'?syncCopy[locale].offline:IS_INTEGRATED_LI_APP&&accountId&&access==='granted'?syncCopy[locale][syncStatus]:(IS_GITHUB_STAGING?t.l09Local:t.local)}</p>
   <p className="auth-privacy">{t.privacy}</p>
  </Card>
 </main>}
 </>;
}
