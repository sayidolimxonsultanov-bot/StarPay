import { useEffect, useRef, useState } from 'react';
import {
  Send,
  Paperclip,
  Smile,
  Check,
  CheckCheck,
  MessageSquare,
} from 'lucide-react';
import {
  collection,
  doc,
  setDoc,
  updateDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  limit,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useApp } from '../context/AppContext';
import { SecureFilePreview } from './SecureFilePreview';
import type { ChatMessageRecord } from '../types';

const EMOJIS = ['👍', '❤️', '🔥', '💎', '🎮', '✅', '🙏', '😊'];

export function ChatPage() {
  const { user, profile, adminOnlineWs, getIdToken, setAuthModalOpen, wsSocket, t, pushToast } =
    useApp();

  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [text, setText] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!user) return;
    const q = query(
      collection(db, 'messages'),
      where('chatUserId', '==', user.uid),
      orderBy('createdAt', 'asc'),
      limit(200)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ChatMessageRecord, 'id'>),
        }));
        setMessages(list);
        // Mark incoming admin messages as read by user
        list.forEach((m) => {
          if (m.senderRole === 'admin' && !m.readByUser) {
            updateDoc(doc(db, 'messages', m.id), { readByUser: true }).catch(() => {});
          }
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'messages')
    );
    return () => unsub();
  }, [user]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    if (!text.trim() && !pendingFile) return;

    setSending(true);
    try {
      let attachmentId = '';
      let attachmentName = '';
      let attachmentMime = '';

      if (pendingFile) {
        const token = await getIdToken();
        if (!token) throw new Error('Требуется вход');
        const fd = new FormData();
        fd.append('file', pendingFile);
        const resp = await fetch('/api/uploads', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: fd,
        });
        const uploaded = await resp.json();
        if (!resp.ok) throw new Error(uploaded.error || 'Ошибка загрузки файла');
        attachmentId = uploaded.fileId;
        attachmentName = uploaded.fileName;
        attachmentMime = uploaded.mimeType;
      }

      const payload: Record<string, unknown> = {
        chatUserId: user.uid,
        senderId: user.uid,
        senderRole: 'user',
        senderName: profile?.username || user.displayName || 'Player',
        text: text.trim(),
        readByAdmin: false,
        readByUser: true,
        createdAt: serverTimestamp(),
      };
      if (attachmentId) {
        payload.attachmentId = attachmentId;
        payload.attachmentName = attachmentName;
        payload.attachmentMime = attachmentMime;
      }

      await setDoc(doc(collection(db, 'messages')), payload);

      if (wsSocket && wsSocket.readyState === WebSocket.OPEN) {
        wsSocket.send(JSON.stringify({ type: 'chat:message', chatUserId: user.uid }));
      }

      setText('');
      setPendingFile(null);
      setEmojiOpen(false);
    } catch (err: any) {
      pushToast('Не удалось отправить сообщение', err?.message, 'error');
    } finally {
      setSending(false);
    }
  };

  const formatTime = (ts: any) => {
    if (!ts) return '';
    const d = ts.toDate ? ts.toDate() : new Date(ts);
    return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  };

  if (!user) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-4">
        <MessageSquare className="w-12 h-12 mx-auto text-teal-500" />
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          {t('nav_chat')}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Авторизуйтесь, чтобы открыть личный чат с администрацией StarPay и сохранять историю переписки.
        </p>
        <button
          onClick={() => setAuthModalOpen(true)}
          className="px-6 py-3 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-semibold text-sm cursor-pointer"
        >
          {t('auth_sign_in')}
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
      <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] overflow-hidden shadow-2xl flex flex-col h-[72vh] min-h-[480px]">
        {/* Chat Header with Real Admin Presence */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div>
            <h1 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Чат с администрацией StarPay
            </h1>
            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 mt-0.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  adminOnlineWs ? 'bg-emerald-500' : 'bg-slate-400'
                }`}
              />
              <span>
                {adminOnlineWs
                  ? 'Администратор в сети (в реальном времени)'
                  : 'Администратор не в сети — сообщение сохранится в истории'}
              </span>
            </div>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-slate-50/70 dark:bg-[#080810]">
          {messages.length === 0 ? (
            <div className="h-full flex items-center justify-center text-sm text-slate-500 text-center">
              Напишите ваш вопрос или прикрепите чек/скриншот — администратор ответит здесь.
            </div>
          ) : (
            messages.map((m) => {
              const mine = m.senderRole === 'user';
              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm space-y-2 ${
                      mine
                        ? 'bg-gradient-to-r from-[#2E7472] to-teal-600 text-white'
                        : 'bg-white dark:bg-[#151525] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white'
                    }`}
                  >
                    {!mine && (
                      <div className="text-[11px] font-bold text-amber-500">
                        {m.senderName || 'Администратор'}
                      </div>
                    )}
                    {m.text && <p className="whitespace-pre-wrap break-words">{m.text}</p>}
                    {m.attachmentId && (
                      <SecureFilePreview
                        fileId={m.attachmentId}
                        fileName={m.attachmentName}
                        mimeType={m.attachmentMime}
                        compact
                      />
                    )}
                    <div
                      className={`flex items-center justify-end gap-1 text-[10px] ${
                        mine ? 'text-white/75' : 'text-slate-400'
                      }`}
                    >
                      <span className="font-mono-num">{formatTime(m.createdAt)}</span>
                      {mine &&
                        (m.readByAdmin ? (
                          <CheckCheck className="w-3.5 h-3.5 text-amber-300" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        ))}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={endRef} />
        </div>

        {/* Input Bar */}
        <form
          onSubmit={handleSend}
          className="p-4 border-t border-slate-200 dark:border-white/10 bg-white dark:bg-[#10101C] space-y-2"
        >
          {pendingFile && (
            <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-violet-500/10 text-xs text-violet-600 dark:text-amber-300">
              <span className="truncate">Файл: {pendingFile.name}</span>
              <button
                type="button"
                onClick={() => setPendingFile(null)}
                className="font-bold cursor-pointer ml-2"
              >
                ×
              </button>
            </div>
          )}

          {emojiOpen && (
            <div className="flex items-center gap-2 pb-1">
              {EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setText((prev) => prev + em)}
                  className="text-lg hover:scale-110 transition-transform cursor-pointer"
                >
                  {em}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2">
            <label className="p-2.5 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer">
              <Paperclip className="w-5 h-5" />
              <input
                type="file"
                accept=".png,.jpg,.jpeg,.webp,.pdf"
                className="hidden"
                onChange={(e) => setPendingFile(e.target.files?.[0] || null)}
              />
            </label>

            <button
              type="button"
              onClick={() => setEmojiOpen((v) => !v)}
              className="p-2.5 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            >
              <Smile className="w-5 h-5" />
            </button>

            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Напишите сообщение..."
              className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#080810] text-sm text-slate-900 dark:text-white"
            />

            <button
              type="submit"
              disabled={sending || (!text.trim() && !pendingFile)}
              className="p-2.5 px-4 rounded-xl bg-gradient-to-r from-[#2E7472] to-teal-600 text-white font-semibold text-sm flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
