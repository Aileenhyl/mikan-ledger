'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Info, KeyRound, LoaderCircle, LockKeyhole, Mail } from 'lucide-react';

const methods = [
  ['password', '密码登录'],
  ['otp', '验证码登录'],
  ['register', '邮箱注册']
] as const;
type Method = typeof methods[number][0];
export type EmailTask = 'register' | 'password' | 'send' | 'verify' | 'resend' | 'confirm';
type Props = {
  perform: (task: EmailTask, email: string, value: string) => Promise<void>;
  busy: boolean;
  enabled: boolean;
  linkMode?: boolean;
};
type Receipt = { mode: Method; email: string; sent: number; loginLink: boolean };
const actionLabels = {
  password: '登录', send: '发送登录验证码', verify: '验证并登录',
  register: '发送注册验证码', confirm: '完成注册并登录', resend: '重新发送'
};

export function EmailForm(props: Props) {
  // Drop any typed values if service availability changes.
  return <EmailPanel key={String(props.enabled) + String(!!props.linkMode)} {...props}/>;
}

function EmailPanel({ perform, busy, enabled, linkMode = false }: Props) {
  const [mode, setMode] = useState<Method>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [show, setShow] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [editing, setEditing] = useState(false);
  const [previewCode, setPreviewCode] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [blurred, setBlurred] = useState(false);
  const emailInput = useRef<HTMLInputElement>(null);
  const codeInput = useRef<HTMLInputElement>(null);
  const base = useId();
  const address = email.trim();
  const validEmail = /^[^\s@]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(address);
  const pending = busy || sending;
  const sameRecipient = receipt?.email.toLowerCase() === address.toLowerCase();
  const matchingReceipt = sameRecipient && receipt?.mode === mode;
  const verifying = enabled ? matchingReceipt && !editing : !linkMode && previewCode;
  const awaitingLink = linkMode && verifying;
  const canResume = matchingReceipt && editing;
  const registering = mode === 'register';
  const passwordBytes = new TextEncoder().encode(password).length;
  const validPassword = registering ? Array.from(password).length >= 10 && passwordBytes <= 72 : password.length > 0;
  const validCode = /^\d{6,10}$/.test(code);
  // A fresh login link uses the same PKCE flow even after an initial sign-up.
  const task = awaitingLink ? 'send' : verifying ? (registering ? 'confirm' : 'verify')
    : registering ? 'register' : mode === 'otp' ? 'send' : 'password';
  const valid = validEmail && (awaitingLink ? seconds === 0 : verifying ? validCode : mode === 'otp' || validPassword);
  const waiting = !verifying && !canResume && sameRecipient && mode !== 'password' && seconds > 0;
  const submitLabel = canResume ? (linkMode ? '查看上次申请' : '继续验证')
    : waiting ? seconds + ' 秒后可发送'
    : awaitingLink ? (seconds > 0 ? seconds + ' 秒后重发' : '重新发送登录链接')
    : linkMode && task === 'register' ? '发送注册确认链接'
    : linkMode && task === 'send' ? '发送登录链接' : actionLabels[task];

  useEffect(() => {
    if (!receipt) return;
    // Time-based countdown also stays correct when a phone backgrounds the page.
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((receipt.sent + 60_000 - Date.now()) / 1000));
      setSeconds(remaining);
      if (!remaining) window.clearInterval(timer);
    };
    const timer = window.setInterval(tick, 1000);
    tick();
    return () => window.clearInterval(timer);
  }, [receipt]);
  useEffect(() => {
    if (verifying && !linkMode) codeInput.current?.focus();
    if (editing && receipt) emailInput.current?.focus();
  }, [verifying, receipt, linkMode, editing]);

  function clearFields() {
    setPassword(''); setShow(false); setCode(''); setBlurred(false); setError('');
  }
  function editAddress() {
    clearFields(); setEditing(true);
    emailInput.current?.select();
  }
  async function submit(event: FormEvent, again = false) {
    event.preventDefault();
    if (!enabled || pending || !validEmail) return;
    if (canResume) { clearFields(); setEmail(receipt.email); setEditing(false); return; }
    if (again ? !verifying || seconds > 0 : !valid || waiting) return;
    const action = again ? (registering && !linkMode ? 'resend' : 'send') : task;
    const value = action === 'password' || action === 'register' ? password
      : action === 'verify' || action === 'confirm' ? code : '';
    setSending(true); setError('');
    try {
      await perform(action, address, value);
      clearFields();
      if (action === 'register' || action === 'send' || action === 'resend') {
        setEmail(address); setEditing(false);
        setSeconds(60);
        setReceipt({ mode, email: address, sent: Date.now(), loginLink: linkMode && action === 'send' });
      }
    } catch (e) {
      setError(e instanceof Error && /[\u4e00-\u9fff]/.test(e.message) ? e.message : '暂时无法完成操作，请稍后重试。');
    } finally {
      setSending(false);
    }
  }

  return <form className="emForm" onSubmit={submit} noValidate method="post" aria-busy={pending}>
    {linkMode && <div className="emNotice emTest" role="note">
      <Info size={17} aria-hidden="true"/><span>测试期间仅支持项目成员邮箱。其他用户请在下方使用 ChatGPT 登录。</span>
    </div>}
    <div className="emModes" role="group" aria-label="邮箱登录与注册">
      {methods.map(([id, label]) =>
        <button type="button" key={id} aria-pressed={mode === id} disabled={pending}
          onClick={() => { if (id !== mode) { clearFields(); setPreviewCode(false); setMode(id); } }}>
          {linkMode && id === 'otp' ? '邮件登录' : label}
        </button>
      )}
    </div>
    {!enabled && <div className="emNotice" role="status">
      <Info size={17} aria-hidden="true"/><span>{linkMode ? '邮箱服务尚未启用，暂时无法注册或登录。' : '仅供预览，暂时无法注册或收取验证码。'}</span>
    </div>}
    {awaitingLink ? <div className="emDelivery">
      <div className="emLabel">
        <strong>{receipt?.loginLink ? '已提交登录申请' : '已提交注册申请'}</strong>
        <button type="button" disabled={pending} onClick={editAddress}>更换邮箱</button>
      </div>
      <div role="status">
        <bdi dir="ltr">{address}</bdi>
        <p>请在发起申请的同一浏览器中打开邮件里的链接。链接仅可使用一次，10 分钟内有效。</p>
        {registering && <p>完成邮箱验证后，即可用注册时设置的密码登录。</p>}
      </div>
    </div> : <>
      <div className="emField">
        <div className="emLabel">
          <label htmlFor={base + 'mail'}>邮箱地址</label>
          {verifying && enabled && <button type="button" disabled={pending} onClick={editAddress}>更换邮箱</button>}
        </div>
        <div className="emInput">
          <Mail size={18} aria-hidden="true"/>
          <input id={base + 'mail'} type="email" name="email" required autoComplete="username"
            inputMode="email" autoCapitalize="none" spellCheck={false} placeholder="name@example.com"
            ref={emailInput} value={email} maxLength={254} disabled={!enabled}
            readOnly={pending || verifying} aria-invalid={blurred && !!email && !validEmail}
            aria-describedby={blurred && !!email && !validEmail ? base + 'badmail' : undefined}
            onBlur={() => setBlurred(true)}
            onChange={e => {
              if (!enabled || pending || verifying) return;
              setEmail(e.target.value); setEditing(true); setError(''); setBlurred(false);
            }}/>
        </div>
        {blurred && !!email && !validEmail &&
          <p className="emError" id={base + 'badmail'}>请填写完整的邮箱地址。</p>}
      </div>

      {canResume ? <p className="emHelp">{linkMode ? '此邮箱已申请过邮件链接。' : '此邮箱已请求验证码，可以继续验证。'}</p> : verifying ? <div className="emField">
        <div className="emLabel">
          <label htmlFor={base + 'otp'}>邮箱验证码</label>
          <button type="button" disabled={!enabled || pending || seconds > 0} onClick={e => submit(e, true)}>
            {seconds > 0 ? seconds + ' 秒后重发' : actionLabels.resend}
          </button>
        </div>
        <div className="emInput">
          <KeyRound size={18} aria-hidden="true"/>
          <input type="text" id={base + 'otp'} ref={codeInput} autoComplete="one-time-code"
            inputMode="numeric" pattern="[0-9]{6,10}" required maxLength={10}
            placeholder="输入邮件中的验证码" disabled={!enabled} readOnly={pending}
            value={code} onChange={e => {setCode(e.target.value.replace(/\D/g, '')); setError('');}}/>
        </div>
        <p role="status" className="emHelp">{!enabled ? '这是验证码输入页预览，未发送邮件。' : registering
          ? '请查收注册验证码。若已注册，请直接登录。'
          : '已注册的邮箱将收到验证码，请查看收件箱或垃圾邮件。'}</p>
      </div> : mode !== 'otp' ? <div className="emField">
        <div className="emLabel"><label htmlFor={base + 'pwd'}>{registering ? '设置密码' : '密码'}</label></div>
        <div className="emInput">
          <LockKeyhole size={18} aria-hidden="true"/>
          <input key={mode} id={base + 'pwd'} name="password" type={show ? 'text' : 'password'}
            placeholder={registering ? '至少 10 个字符' : '请输入登录密码'}
            autoComplete={registering ? 'new-password' : 'current-password'}
            autoCapitalize="none" spellCheck={false} required minLength={registering?10:1}
            value={password} disabled={!enabled} readOnly={pending}
            aria-describedby={base + 'limit'}
            onChange={e => {if (enabled) {setPassword(e.target.value); setError('');}}}/>
          <button type="button" className="emToggle" aria-label={show ? '隐藏密码' : '显示密码'}
            disabled={pending || !enabled} onClick={() => setShow(v => !v)}>
            {show ? <EyeOff size={19} aria-hidden="true"/> : <Eye size={19} aria-hidden="true"/>}
          </button>
        </div>
        <p id={base + 'limit'} className={registering && passwordBytes > 72 ? 'emError' : 'emHelp'}>
          {registering && passwordBytes > 72 ? '密码超过 72 字节，请缩短后重试。'
            : password && !validPassword ? '密码至少需要 10 个字符。'
            : linkMode ? (registering ? '请设置至少 10 个字符的密码，再通过邮件链接验证邮箱。' : '忘记密码时，可以改用邮件登录。')
            : registering ? '注册后可用密码或邮箱验证码登录。' : '忘记密码时，可以改用验证码登录。'}
        </p>
      </div> : <p className="emHelp">{linkMode ? '登录链接仅发送至已注册的邮箱。首次使用请选择「邮箱注册」。' : '验证码仅发送至已注册的邮箱。首次使用请选择「邮箱注册」。'}</p>}
    </>}
    {error && <p className="emError" role="alert">{error}</p>}
    {!linkMode && !enabled && mode !== 'password' ? <button className="primary emSubmit" type="button" onClick={()=>setPreviewCode(!previewCode)}>
      {previewCode ? '返回上一步' : '预览验证码输入页'}
    </button> : <button className="primary emSubmit" type="submit" disabled={!enabled || pending || (!valid && !canResume) || waiting}>
      {pending && <LoaderCircle size={18} aria-hidden="true"/>}
      {pending ? '处理中…' : submitLabel}
    </button>}
  </form>;
}
