import React, { useState, useEffect, useRef } from 'react';
import { useTrading } from '../context/TradingContext';
import { apiUrl } from '../utils/api';
import { SupportTicket, SupportTicketStatus } from '../types';
import {
  MessageSquare,
  Search,
  Send,
  ArrowLeft,
  Clock,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';

interface SupportTicketsPanelProps {
  role: 'MANAGER' | 'ADMIN';
  actorId?: string;
  actorName?: string;
  isLight?: boolean;
}

export const SupportTicketsPanel: React.FC<SupportTicketsPanelProps> = ({
  role,
  actorId,
  actorName,
  isLight = false,
}) => {
  const { latestSupportTicket } = useTrading();
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'ALL' | SupportTicketStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const basePath = role === 'ADMIN' ? '/api/admin/support/tickets' : '/api/manager/support/tickets';

  const getStaffHeaders = (): Record<string, string> => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    try {
      const token =
        role === 'ADMIN'
          ? localStorage.getItem('fxtrade_admin_token') || sessionStorage.getItem('fxtrade_tab_token')
          : localStorage.getItem('fxtrade_manager_token') || sessionStorage.getItem('fxtrade_tab_token');
      if (token) h['Authorization'] = `Bearer ${token}`;
    } catch {
      // ignore storage error
    }
    return h;
  };

  const fetchTickets = async () => {
    setIsLoading(true);
    try {
      const res = await fetch(apiUrl(basePath), { headers: getStaffHeaders() });
      const data = await res.json();
      if (data?.success && Array.isArray(data.tickets)) {
        setTickets(data.tickets);
      }
    } catch {
      // ignore
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchTickets();
  }, [role]);

  useEffect(() => {
    if (!latestSupportTicket) return;
    setTickets((prev) => {
      const others = prev.filter((t) => t.id !== latestSupportTicket.id);
      return [latestSupportTicket, ...others].sort((a, b) => b.updatedAt - a.updatedAt);
    });
  }, [latestSupportTicket]);

  const activeTicket = tickets.find((t) => t.id === selectedId) || null;

  useEffect(() => {
    if (activeTicket) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeTicket?.id, activeTicket?.messages.length]);

  const filteredTickets = tickets.filter((t) => {
    if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        t.id.toLowerCase().includes(q) ||
        t.userName.toLowerCase().includes(q) ||
        (t.userEmail || '').toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !replyText.trim() || isSending) return;
    setIsSending(true);
    try {
      const res = await fetch(apiUrl(`${basePath}/${activeTicket.id}/reply`), {
        method: 'POST',
        headers: getStaffHeaders(),
        body: JSON.stringify({
          actorId: actorId || (role === 'ADMIN' ? 'usr_admin_001' : 'usr_manager_ops_01'),
          actorName: actorName || (role === 'ADMIN' ? 'Super Admin' : 'Raksha (Manager)'),
          actorRole: role,
          text: replyText.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success && data.ticket) {
        setTickets((prev) => [data.ticket, ...prev.filter((t) => t.id !== data.ticket.id)]);
        setReplyText('');
      }
    } finally {
      setIsSending(false);
    }
  };

  const handleUpdateStatus = async (status: SupportTicketStatus) => {
    if (!activeTicket) return;
    try {
      const res = await fetch(apiUrl(`${basePath}/${activeTicket.id}/status`), {
        method: 'POST',
        headers: getStaffHeaders(),
        body: JSON.stringify({
          status,
          actorName: actorName || (role === 'ADMIN' ? 'Super Admin' : 'Raksha (Manager)'),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success && data.ticket) {
        setTickets((prev) => [data.ticket, ...prev.filter((t) => t.id !== data.ticket.id)]);
      }
    } catch {
      // ignore
    }
  };

  const getStatusBadge = (status: SupportTicketStatus) => {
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

  const openCount = tickets.filter((t) => t.status === 'OPEN' || t.status === 'IN_PROGRESS').length;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className={`text-base font-black flex items-center space-x-2 ${isLight ? 'text-slate-900' : 'text-white'}`}>
            <MessageSquare className="w-5 h-5 text-emerald-400" />
            <span>Trader Support Tickets &amp; Live Chat</span>
            {openCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500/20 text-amber-400 border border-amber-500/30">
                {openCount} Active
              </span>
            )}
          </h3>
          <p className={`text-xs ${isLight ? 'text-slate-500' : 'text-gray-400'}`}>
            Respond to trader inquiries in real time and keep complete ticket resolution history
          </p>
        </div>

        <button
          type="button"
          onClick={fetchTickets}
          className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center space-x-1.5 self-start sm:self-auto ${
            isLight ? 'bg-white border-slate-200 text-slate-700' : 'bg-[#161a26] border-[#262c3e] text-gray-200'
          }`}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Split Pane Inbox */}
      <div
        className={`rounded-3xl border overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[540px] max-h-[75vh] ${
          isLight ? 'bg-white border-slate-200' : 'bg-[#141824] border-[#242c40]'
        }`}
      >
        {/* Left List (Hidden on mobile when a ticket is selected) */}
        <div
          className={`lg:col-span-5 border-r flex flex-col min-h-0 ${
            isLight ? 'border-slate-200' : 'border-[#242c40]'
          } ${activeTicket ? 'hidden lg:flex' : 'flex'}`}
        >
          <div className="p-3 space-y-2.5 border-b border-white/5 shrink-0">
            <div
              className={`flex items-center space-x-2 px-3 py-2 rounded-xl border ${
                isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#0e121b] border-[#242c40]'
              }`}
            >
              <Search className="w-4 h-4 text-gray-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search trader, ticket ID, subject..."
                className="bg-transparent text-xs outline-none w-full"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(['ALL', 'OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-black border transition ${
                    statusFilter === st
                      ? 'bg-emerald-500/20 border-emerald-500 text-emerald-400'
                      : isLight
                      ? 'bg-slate-50 border-slate-200 text-slate-600'
                      : 'bg-[#0e121b] border-[#242c40] text-gray-400'
                  }`}
                >
                  {st.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-white/5">
            {filteredTickets.length === 0 ? (
              <div className="p-8 text-center text-xs text-gray-500">No support tickets found.</div>
            ) : (
              filteredTickets.map((t) => {
                const lastMsg = t.messages[t.messages.length - 1];
                const isSelected = activeTicket?.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedId(t.id)}
                    className={`w-full text-left p-3.5 transition space-y-1.5 ${
                      isSelected
                        ? isLight
                          ? 'bg-emerald-50'
                          : 'bg-emerald-500/10'
                        : isLight
                        ? 'hover:bg-slate-50'
                        : 'hover:bg-white/5'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black truncate">{t.userName}</span>
                      <span className={`text-[9px] font-black px-2 py-0.5 rounded-full border ${getStatusBadge(t.status)}`}>
                        {t.status.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="text-xs font-bold truncate text-emerald-400">{t.subject}</div>
                    <div className="flex items-center justify-between text-[10px] text-gray-400 gap-2">
                      <span className="truncate">{lastMsg?.text}</span>
                      <span className="shrink-0 font-mono">{t.id}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Chat Thread */}
        <div className={`lg:col-span-7 flex flex-col min-h-0 ${activeTicket ? 'flex' : 'hidden lg:flex'}`}>
          {!activeTicket ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-gray-500 space-y-2">
              <MessageSquare className="w-10 h-10 opacity-40" />
              <p className="text-xs font-bold">Select a support ticket from the left to view full history and reply.</p>
            </div>
          ) : (
            <>
              {/* Thread Header */}
              <div className="p-3.5 border-b border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
                <div className="flex items-center space-x-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    className="lg:hidden p-1.5 rounded-lg hover:bg-white/10"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-black truncate">{activeTicket.subject}</div>
                    <div className="text-[10px] text-gray-400 font-mono truncate">
                      {activeTicket.userName} ({activeTicket.userEmail || activeTicket.userId}) • {activeTicket.category}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleUpdateStatus('IN_PROGRESS')}
                    className="px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-400 text-[10px] font-black"
                  >
                    In Progress
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUpdateStatus('RESOLVED')}
                    className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-400 text-[10px] font-black flex items-center space-x-1"
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Resolve</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUpdateStatus('CLOSED')}
                    className="px-2.5 py-1 rounded-lg bg-slate-500/15 hover:bg-slate-500/25 border border-slate-500/30 text-gray-300 text-[10px] font-black"
                  >
                    Close
                  </button>
                </div>
              </div>

              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {activeTicket.messages.map((m) => {
                  const isStaff = m.senderRole === 'MANAGER' || m.senderRole === 'ADMIN';
                  return (
                    <div key={m.id} className={`flex ${isStaff ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs space-y-1 shadow ${
                          isStaff
                            ? 'bg-sky-500 text-slate-950 rounded-br-sm'
                            : isLight
                            ? 'bg-slate-100 text-slate-900 border border-slate-200 rounded-bl-sm'
                            : 'bg-[#1b2234] text-gray-100 border border-[#2b344d] rounded-bl-sm'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3 text-[10px] font-black opacity-80">
                          <span>{isStaff ? `${m.senderName} (${m.senderRole})` : m.senderName}</span>
                          <span className="flex items-center space-x-1">
                            <Clock className="w-2.5 h-2.5" />
                            <span>
                              {new Date(m.timestamp).toLocaleString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap leading-relaxed font-medium">{m.text}</p>
                      </div>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {/* Reply Input */}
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
                  placeholder="Write a reply to the trader..."
                  className={`flex-1 min-h-[44px] border rounded-xl px-3.5 text-xs sm:text-sm focus:outline-none ${
                    isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-[#151b29] border-[#2a334a] text-white'
                  }`}
                />
                <button
                  type="submit"
                  disabled={!replyText.trim() || isSending}
                  className="min-h-[44px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-black text-xs flex items-center space-x-1.5 transition shrink-0"
                >
                  <Send className="w-4 h-4" />
                  <span>Reply</span>
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
