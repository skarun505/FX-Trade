import React, { useState, useEffect, useRef } from 'react';
import { useTrading } from '../context/TradingContext';
import { apiUrl, getAuthHeaders } from '../utils/api';
import { SupportTicket, SupportTicketCategory } from '../types';
import {
  X,
  MessageSquare,
  Plus,
  Send,
  ArrowLeft,
  Clock,
  CheckCircle2,
  AlertCircle,
  Sparkles,
} from 'lucide-react';

interface SupportChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialCategory?: SupportTicketCategory;
  initialSubject?: string;
}

const CATEGORIES: Array<{ id: SupportTicketCategory; label: string }> = [
  { id: 'DEPOSIT', label: 'Deposit' },
  { id: 'WITHDRAWAL', label: 'Withdrawal' },
  { id: 'CRYPTO_VIP', label: 'Crypto > ₹1L' },
  { id: 'KYC', label: 'Aadhaar KYC' },
  { id: 'TRADING', label: 'Trading' },
  { id: 'GENERAL', label: 'General' },
];

export const SupportChatModal: React.FC<SupportChatModalProps> = ({
  isOpen,
  onClose,
  initialCategory = 'GENERAL',
  initialSubject = '',
}) => {
  const { account, theme, latestSupportTicket } = useTrading();
  const isLight = theme === 'light';

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [view, setView] = useState<'LIST' | 'NEW' | 'CHAT'>('LIST');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'RESOLVED'>('ALL');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);

  // New Ticket Form
  const [category, setCategory] = useState<SupportTicketCategory>(initialCategory);
  const [subject, setSubject] = useState(initialSubject);
  const [firstMessage, setFirstMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Chat Reply
  const [replyText, setReplyText] = useState('');
  const [isSendingReply, setIsSendingReply] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const fetchTickets = async () => {
    if (!account.id) return;
    setIsLoading(true);
    try {
      const res = await fetch(apiUrl(`/api/support/tickets/user/${account.id}`), { headers: getAuthHeaders() });
      const data = await res.json();
      if (data?.success && Array.isArray(data.tickets)) {
        setTickets(data.tickets);
      }
    } catch {
      // ignore transient error
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && account.id) {
      fetchTickets();
      if (initialSubject) {
        setCategory(initialCategory);
        setSubject(initialSubject);
        setView('NEW');
      }
    }
  }, [isOpen, account.id]);

  // Real-time WebSocket updates for this trader's tickets
  useEffect(() => {
    if (!latestSupportTicket || latestSupportTicket.userId !== account.id) return;
    setTickets((prev) => {
      const others = prev.filter((t) => t.id !== latestSupportTicket.id);
      return [latestSupportTicket, ...others].sort((a, b) => b.updatedAt - a.updatedAt);
    });
  }, [latestSupportTicket, account.id]);

  const activeTicket = tickets.find((t) => t.id === selectedTicketId) || null;

  useEffect(() => {
    if (view === 'CHAT') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [view, activeTicket?.messages.length]);

  if (!isOpen) return null;

  const filteredTickets = tickets.filter((t) => {
    if (statusFilter === 'OPEN') return t.status === 'OPEN' || t.status === 'IN_PROGRESS';
    if (statusFilter === 'RESOLVED') return t.status === 'RESOLVED' || t.status === 'CLOSED';
    return true;
  });

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!subject.trim() || !firstMessage.trim()) {
      setErrorMsg('Please enter both a subject and your message.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch(apiUrl('/api/support/tickets'), {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          userId: account.id,
          category,
          subject: subject.trim(),
          message: firstMessage.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.ticket) {
        setErrorMsg(data.error || 'Could not create support ticket.');
      } else {
        setTickets((prev) => [data.ticket, ...prev.filter((t) => t.id !== data.ticket.id)]);
        setSelectedTicketId(data.ticket.id);
        setSubject('');
        setFirstMessage('');
        setView('CHAT');
      }
    } catch {
      setErrorMsg('Network error. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !replyText.trim() || isSendingReply) return;

    const textToSend = replyText.trim();
    setIsSendingReply(true);
    try {
      const res = await fetch(apiUrl(`/api/support/tickets/${activeTicket.id}/messages`), {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          userId: account.id,
          text: textToSend,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success && data.ticket) {
        setTickets((prev) => [data.ticket, ...prev.filter((t) => t.id !== data.ticket.id)]);
        setReplyText('');
      }
    } finally {
      setIsSendingReply(false);
    }
  };

  const getStatusBadge = (status: SupportTicket['status']) => {
    switch (status) {
      case 'OPEN':
        return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
      case 'IN_PROGRESS':
        return 'bg-sky-500/15 text-sky-400 border-sky-500/30';
      case 'RESOLVED':
        return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
      default:
        return 'bg-slate-500/15 text-gray-400 border-slate-500/30';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md sm:p-4 animate-in fade-in duration-150">
      <div
        className={`w-full sm:max-w-2xl h-[92dvh] sm:h-[82vh] rounded-t-3xl sm:rounded-3xl border shadow-2xl flex flex-col overflow-hidden ${
          isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-[#131824] border-[#262e45] text-gray-100'
        }`}
      >
        {/* Top Modal Header */}
        <div
          className={`px-4 py-3.5 border-b flex items-center justify-between gap-2 shrink-0 ${
            isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#0f131d] border-[#242c40]'
          }`}
        >
          <div className="flex items-center space-x-2.5 min-w-0">
            {view !== 'LIST' && (
              <button
                type="button"
                onClick={() => {
                  setView('LIST');
                  setErrorMsg(null);
                }}
                className="p-2 rounded-xl hover:bg-white/10 transition shrink-0"
                title="Back to tickets"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <MessageSquare className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black truncate">
                {view === 'NEW'
                  ? 'Raise Support Ticket'
                  : view === 'CHAT' && activeTicket
                  ? activeTicket.subject
                  : 'FX Trade Support Desk'}
              </h3>
              <p className="text-[10px] text-gray-400 truncate">
                {view === 'CHAT' && activeTicket
                  ? `${activeTicket.id} • ${activeTicket.category}`
                  : 'Live ticket chat & full past conversation history'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-white/10 text-gray-400 hover:text-white transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        {view === 'LIST' && (
          <div className="flex-1 flex flex-col min-h-0">
            {/* Action + Filter Bar */}
            <div className="p-3.5 sm:p-4 space-y-3 border-b border-white/5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setView('NEW');
                }}
                className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-xs sm:text-sm flex items-center justify-center space-x-2 shadow-lg shadow-emerald-500/20 active:scale-[0.99] transition"
              >
                <Plus className="w-4 h-4" />
                <span>Raise New Support Ticket</span>
              </button>

              <div className="flex items-center gap-2">
                {(['ALL', 'OPEN', 'RESOLVED'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setStatusFilter(tab)}
                    className={`flex-1 py-2 rounded-xl text-[11px] font-black border transition ${
                      statusFilter === tab
                        ? 'bg-emerald-500/20 border-emerald-500 text-emerald-400'
                        : isLight
                        ? 'bg-slate-50 border-slate-200 text-slate-600'
                        : 'bg-[#0e121b] border-[#242c40] text-gray-400'
                    }`}
                  >
                    {tab === 'ALL' ? `All (${tickets.length})` : tab === 'OPEN' ? 'Open' : 'History / Resolved'}
                  </button>
                ))}
              </div>
            </div>

            {/* Tickets List */}
            <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-2.5">
              {isLoading && tickets.length === 0 ? (
                <div className="text-center py-12 text-xs text-gray-400">Loading your tickets...</div>
              ) : filteredTickets.length === 0 ? (
                <div className="text-center py-12 space-y-2">
                  <Sparkles className="w-8 h-8 text-emerald-400 mx-auto opacity-70" />
                  <p className="text-xs font-bold">No tickets in this view yet.</p>
                  <p className="text-[11px] text-gray-400">
                    Tap &ldquo;Raise New Support Ticket&rdquo; to chat with our Operations Manager.
                  </p>
                </div>
              ) : (
                filteredTickets.map((t) => {
                  const lastMsg = t.messages[t.messages.length - 1];
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setSelectedTicketId(t.id);
                        setView('CHAT');
                      }}
                      className={`w-full text-left p-3.5 rounded-2xl border transition space-y-2 active:scale-[0.99] ${
                        isLight
                          ? 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                          : 'bg-[#0e121b] hover:bg-[#171d2b] border-[#232b3e]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono font-bold text-gray-400">
                          {t.id} • {t.category}
                        </span>
                        <span
                          className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${getStatusBadge(t.status)}`}
                        >
                          {t.status.replace('_', ' ')}
                        </span>
                      </div>
                      <div className="text-xs sm:text-sm font-black truncate">{t.subject}</div>
                      {lastMsg && (
                        <div className="flex items-center justify-between gap-2 text-[11px] text-gray-400">
                          <span className="truncate">
                            <strong className={lastMsg.senderRole !== 'TRADER' ? 'text-sky-400' : ''}>
                              {lastMsg.senderRole === 'TRADER' ? 'You' : lastMsg.senderName}:
                            </strong>{' '}
                            {lastMsg.text}
                          </span>
                          <span className="text-[10px] shrink-0 flex items-center space-x-1">
                            <Clock className="w-3 h-3" />
                            <span>
                              {new Date(t.updatedAt).toLocaleDateString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                              })}
                            </span>
                          </span>
                        </div>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        {view === 'NEW' && (
          <form onSubmit={handleCreateTicket} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div>
              <label className="text-xs font-bold block mb-2">1. Choose Topic</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCategory(c.id)}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition ${
                      category === c.id
                        ? 'bg-emerald-500/20 border-emerald-500 text-emerald-400'
                        : isLight
                        ? 'bg-slate-50 border-slate-200 text-slate-700'
                        : 'bg-[#0e121b] border-[#242c40] text-gray-300'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-bold block mb-1.5">2. Subject *</label>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g. Deposit UTR not credited / Crypto > ₹1L request"
                className={`w-full border rounded-xl px-3.5 py-3 text-xs sm:text-sm font-semibold focus:outline-none ${
                  isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-[#0e121b] border-[#242c40] text-white'
                }`}
              />
            </div>

            <div>
              <label className="text-xs font-bold block mb-1.5">3. Describe Your Concern *</label>
              <textarea
                rows={4}
                required
                value={firstMessage}
                onChange={(e) => setFirstMessage(e.target.value)}
                placeholder="Share transaction ID, amount, or details so our Manager can resolve it quickly..."
                className={`w-full border rounded-xl px-3.5 py-3 text-xs sm:text-sm focus:outline-none resize-none ${
                  isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-[#0e121b] border-[#242c40] text-white'
                }`}
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-sm shadow-xl shadow-emerald-500/20 transition"
            >
              {isSubmitting ? 'Creating Ticket...' : 'Submit Ticket & Start Chat'}
            </button>
          </form>
        )}

        {view === 'CHAT' && activeTicket && (
          <div className="flex-1 flex flex-col min-h-0">
            {/* Status Sub-Bar */}
            <div className="px-4 py-2 border-b border-white/5 flex items-center justify-between text-[11px] shrink-0">
              <span
                className={`font-black px-2.5 py-0.5 rounded-full border ${getStatusBadge(activeTicket.status)}`}
              >
                {activeTicket.status.replace('_', ' ')}
              </span>
              {activeTicket.resolvedBy && (
                <span className="text-emerald-400 flex items-center space-x-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Handled by {activeTicket.resolvedBy}</span>
                </span>
              )}
            </div>

            {/* Messages Feed */}
            <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-3">
              {activeTicket.messages.map((m) => {
                const isTrader = m.senderRole === 'TRADER';
                return (
                  <div key={m.id} className={`flex ${isTrader ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs space-y-1 shadow ${
                        isTrader
                          ? 'bg-emerald-500 text-slate-950 rounded-br-sm'
                          : isLight
                          ? 'bg-slate-100 text-slate-900 border border-slate-200 rounded-bl-sm'
                          : 'bg-[#1b2234] text-gray-100 border border-[#2b344d] rounded-bl-sm'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3 text-[10px] font-black opacity-80">
                        <span>{isTrader ? 'You' : `${m.senderName} (${m.senderRole})`}</span>
                        <span>
                          {new Date(m.timestamp).toLocaleTimeString('en-IN', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <p className="whitespace-pre-wrap leading-relaxed font-medium">{m.text}</p>
                    </div>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>

            {/* Sticky Reply Box */}
            <form
              onSubmit={handleSendReply}
              className={`p-3 border-t flex items-center gap-2 shrink-0 ${
                isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#0f131d] border-[#242c40]'
              }`}
            >
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={
                  activeTicket.status === 'RESOLVED' || activeTicket.status === 'CLOSED'
                    ? 'Reply to reopen this ticket...'
                    : 'Type your message...'
                }
                className={`flex-1 min-h-[44px] border rounded-xl px-3.5 text-xs sm:text-sm focus:outline-none ${
                  isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-[#151b29] border-[#2a334a] text-white'
                }`}
              />
              <button
                type="submit"
                disabled={!replyText.trim() || isSendingReply}
                className="min-h-[44px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-black text-xs flex items-center space-x-1.5 transition shrink-0"
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">Send</span>
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
