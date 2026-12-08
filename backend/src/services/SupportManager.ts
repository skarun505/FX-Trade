import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import {
  SupportMessage,
  SupportTicket,
  SupportTicketCategory,
  SupportTicketStatus,
  UserRole,
} from '../types.js';
import { SupabaseDb } from '../db/supabase.js';

export class SupportManager {
  private tickets: SupportTicket[] = [];

  constructor() {
    this.loadLocalTickets();
    this.initFromSupabase();
  }

  private getDataFile(): string {
    const cwd = process.cwd();
    const backendData = path.resolve(cwd, 'backend', 'data');
    const dir = fs.existsSync(path.resolve(cwd, 'backend'))
      ? backendData
      : path.resolve(cwd, 'data');
    if (!fs.existsSync(dir)) {
      try {
        fs.mkdirSync(dir, { recursive: true });
      } catch {
        // ignore mkdir error
      }
    }
    return path.resolve(dir, 'support_tickets.json');
  }

  private loadLocalTickets() {
    try {
      const f = this.getDataFile();
      if (fs.existsSync(f)) {
        const parsed = JSON.parse(fs.readFileSync(f, 'utf8'));
        if (Array.isArray(parsed)) {
          this.tickets = parsed;
        }
      }
    } catch (err: any) {
      console.warn('[SupportManager] Failed to load local support_tickets.json:', err.message);
    }
  }

  private saveLocalTickets() {
    try {
      fs.writeFileSync(this.getDataFile(), JSON.stringify(this.tickets, null, 2), 'utf8');
    } catch (err: any) {
      console.warn('[SupportManager] Failed to save local support_tickets.json:', err.message);
    }
  }

  private async initFromSupabase() {
    try {
      const remote = await SupabaseDb.loadSupportTickets();
      if (remote.length > 0) {
        const map = new Map<string, SupportTicket>();
        for (const t of this.tickets) map.set(t.id, t);
        for (const t of remote) {
          const existing = map.get(t.id);
          if (!existing || (t.updatedAt || 0) >= (existing.updatedAt || 0)) {
            map.set(t.id, t);
          }
        }
        this.tickets = Array.from(map.values()).sort((a, b) => b.updatedAt - a.updatedAt);
        this.saveLocalTickets();
      }
    } catch (err: any) {
      console.warn('[SupportManager] Supabase sync warning:', err.message);
    }
  }

  private persistTicket(ticket: SupportTicket) {
    this.saveLocalTickets();
    SupabaseDb.saveSupportTicket(ticket).catch(() => {});
  }

  public createTicket(params: {
    userId: string;
    userName: string;
    userEmail?: string;
    category: SupportTicketCategory;
    subject: string;
    message: string;
  }): SupportTicket {
    const now = Date.now();
    const shortNum = Math.floor(100000 + Math.random() * 900000);
    const ticket: SupportTicket = {
      id: `FXT-TKT-${shortNum}`,
      userId: params.userId,
      userName: params.userName || 'Trader',
      userEmail: params.userEmail,
      category: params.category || 'GENERAL',
      subject: params.subject.trim(),
      status: 'OPEN',
      createdAt: now,
      updatedAt: now,
      messages: [
        {
          id: uuidv4(),
          senderId: params.userId,
          senderName: params.userName || 'Trader',
          senderRole: 'TRADER',
          text: params.message.trim(),
          timestamp: now,
        },
      ],
    };

    this.tickets.unshift(ticket);
    this.persistTicket(ticket);
    return { ...ticket, messages: [...ticket.messages] };
  }

  public addMessage(params: {
    ticketId: string;
    senderId: string;
    senderName: string;
    senderRole: UserRole;
    text: string;
  }): { success: boolean; ticket?: SupportTicket; error?: string } {
    const ticket = this.tickets.find((t) => t.id === params.ticketId);
    if (!ticket) return { success: false, error: 'Support ticket not found' };

    const cleanText = params.text.trim();
    if (!cleanText) return { success: false, error: 'Message cannot be empty' };

    const now = Date.now();
    const msg: SupportMessage = {
      id: uuidv4(),
      senderId: params.senderId,
      senderName: params.senderName,
      senderRole: params.senderRole,
      text: cleanText,
      timestamp: now,
    };

    ticket.messages.push(msg);
    ticket.updatedAt = now;

    if (params.senderRole === 'TRADER' && (ticket.status === 'RESOLVED' || ticket.status === 'CLOSED')) {
      ticket.status = 'OPEN';
      ticket.resolvedAt = undefined;
      ticket.resolvedBy = undefined;
    } else if ((params.senderRole === 'MANAGER' || params.senderRole === 'ADMIN') && ticket.status === 'OPEN') {
      ticket.status = 'IN_PROGRESS';
    }

    this.tickets = [ticket, ...this.tickets.filter((t) => t.id !== ticket.id)];
    this.persistTicket(ticket);
    return { success: true, ticket: { ...ticket, messages: [...ticket.messages] } };
  }

  public updateStatus(params: {
    ticketId: string;
    status: SupportTicketStatus;
    actorName?: string;
  }): { success: boolean; ticket?: SupportTicket; error?: string } {
    const ticket = this.tickets.find((t) => t.id === params.ticketId);
    if (!ticket) return { success: false, error: 'Support ticket not found' };

    ticket.status = params.status;
    ticket.updatedAt = Date.now();
    if (params.status === 'RESOLVED' || params.status === 'CLOSED') {
      ticket.resolvedAt = ticket.updatedAt;
      ticket.resolvedBy = params.actorName || 'Support Desk';
    } else {
      ticket.resolvedAt = undefined;
      ticket.resolvedBy = undefined;
    }

    this.persistTicket(ticket);
    return { success: true, ticket: { ...ticket, messages: [...ticket.messages] } };
  }

  public getTicketsForUser(userId: string): SupportTicket[] {
    return this.tickets
      .filter((t) => t.userId === userId)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((t) => ({ ...t, messages: [...t.messages] }));
  }

  public getAllTickets(): SupportTicket[] {
    return this.tickets
      .slice()
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((t) => ({ ...t, messages: [...t.messages] }));
  }
}
