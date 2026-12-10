import express, { Express } from 'express';
import { AdminManager } from '../admin/AdminManager.js';
import { SupportManager } from '../services/SupportManager.js';
import { securityFirewall } from '../security/SecurityFirewall.js';
import { sendToStaff, sendToUser } from '../ws/wsHub.js';
import { traderAccountSessions, activeStaffSessions } from '../services/sessionStore.js';
import { SupportTicketCategory, SupportTicketStatus, UserRole } from '../types.js';

export function registerSupportRoutes(
  app: Express,
  deps: {
    adminManager: AdminManager;
    supportManager: SupportManager;
  }
) {
  const { adminManager, supportManager } = deps;

  const broadcastTicket = (ticket: ReturnType<SupportManager['createTicket']>) => {
    sendToUser(ticket.userId, { type: 'SUPPORT_TICKET_UPDATED', ticket });
    sendToStaff({ type: 'SUPPORT_TICKET_UPDATED', ticket });
  };

  const requireTrader = securityFirewall.requireTraderOrStaff(traderAccountSessions, activeStaffSessions);

  // ================= TRADER SUPPORT TICKET & CHAT ENDPOINTS =================
  app.post('/api/support/tickets', requireTrader, (req: express.Request, res: express.Response) => {
    const { userId, category, subject, message } = req.body || {};
    if (!userId) return res.status(400).json({ error: 'userId is required' });

    const user = adminManager.getUser(userId);
    if (!user) return res.status(404).json({ error: 'Trader account not found' });

    const cleanSubject = securityFirewall.sanitizeString(String(subject || ''));
    const cleanMsg = securityFirewall.sanitizeString(String(message || ''));
    if (!cleanSubject || !cleanMsg) {
      return res.status(400).json({ error: 'Subject and message are required' });
    }

    const allowedCategories: SupportTicketCategory[] = [
      'DEPOSIT',
      'WITHDRAWAL',
      'CRYPTO_VIP',
      'KYC',
      'TRADING',
      'GENERAL',
    ];
    const safeCategory: SupportTicketCategory = allowedCategories.includes(category)
      ? category
      : 'GENERAL';

    const ticket = supportManager.createTicket({
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      category: safeCategory,
      subject: cleanSubject,
      message: cleanMsg,
    });

    broadcastTicket(ticket);
    res.json({ success: true, ticket });
  });

  app.get('/api/support/tickets/user/:userId', requireTrader, (req: express.Request, res: express.Response) => {
    const userId = String(req.params.userId || '');
    if (!userId) return res.status(400).json({ error: 'userId is required' });
    const tickets = supportManager.getTicketsForUser(userId);
    res.json({ success: true, tickets });
  });

  app.post('/api/support/tickets/:ticketId/messages', requireTrader, (req: express.Request, res: express.Response) => {
    const ticketId = String(req.params.ticketId || '');
    const { userId, text } = req.body || {};
    if (!userId) return res.status(400).json({ error: 'userId is required' });

    const user = adminManager.getUser(userId);
    if (!user) return res.status(404).json({ error: 'Trader account not found' });

    const cleanText = securityFirewall.sanitizeString(String(text || ''));
    if (!cleanText) return res.status(400).json({ error: 'Message text is required' });

    const result = supportManager.addMessage({
      ticketId,
      senderId: user.id,
      senderName: user.name,
      senderRole: 'TRADER',
      text: cleanText,
    });

    if (!result.success || !result.ticket) {
      return res.status(404).json({ error: result.error || 'Ticket not found' });
    }

    broadcastTicket(result.ticket);
    sendToUser(result.ticket.userId, {
      type: 'USER_NOTIFICATION',
      userId: result.ticket.userId,
      title: 'Support Ticket Updated',
      message: `${result.ticket.subject} status changed to ${status}.`,
      category: 'SUPPORT',
      timestamp: Date.now(),
    });
    res.json({ success: true, ticket: result.ticket });
  });

  // ================= MANAGER & ADMIN SUPPORT TICKET ENDPOINTS =================
  const handleGetAllTickets = (_req: express.Request, res: express.Response) => {
    res.json({ success: true, tickets: supportManager.getAllTickets() });
  };

  const handleStaffReply = (defaultRole: UserRole) => (req: express.Request, res: express.Response) => {
    const ticketId = String(req.params.ticketId || '');
    const { actorId, actorName, actorRole, text } = req.body || {};
    const cleanText = securityFirewall.sanitizeString(String(text || ''));
    if (!cleanText) return res.status(400).json({ error: 'Reply message cannot be empty' });

    const result = supportManager.addMessage({
      ticketId,
      senderId: actorId || (defaultRole === 'ADMIN' ? 'usr_admin_001' : 'usr_manager_ops_01'),
      senderName: actorName || (defaultRole === 'ADMIN' ? 'Super Admin' : 'Operations Manager'),
      senderRole: actorRole === 'ADMIN' || actorRole === 'MANAGER' ? actorRole : defaultRole,
      text: cleanText,
    });

    if (!result.success || !result.ticket) {
      return res.status(404).json({ error: result.error || 'Ticket not found' });
    }

    broadcastTicket(result.ticket);
    sendToUser(result.ticket.userId, {
      type: 'USER_NOTIFICATION',
      userId: result.ticket.userId,
      title: 'Support Ticket Updated',
      message: `${result.ticket.subject} status changed to ${status}.`,
      category: 'SUPPORT',
      timestamp: Date.now(),
    });
    res.json({ success: true, ticket: result.ticket });
  };

  const handleStatusUpdate = (defaultRole: UserRole) => (req: express.Request, res: express.Response) => {
    const ticketId = String(req.params.ticketId || '');
    const { status, actorName } = req.body || {};
    const validStatuses: SupportTicketStatus[] = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid ticket status' });
    }

    const result = supportManager.updateStatus({
      ticketId,
      status,
      actorName: actorName || (defaultRole === 'ADMIN' ? 'Super Admin' : 'Operations Manager'),
    });

    if (!result.success || !result.ticket) {
      return res.status(404).json({ error: result.error || 'Ticket not found' });
    }

    broadcastTicket(result.ticket);
    sendToUser(result.ticket.userId, {
      type: 'USER_NOTIFICATION',
      userId: result.ticket.userId,
      title: 'Support Ticket Updated',
      message: `${result.ticket.subject} status changed to ${status}.`,
      category: 'SUPPORT',
      timestamp: Date.now(),
    });
    res.json({ success: true, ticket: result.ticket });
  };

  app.get('/api/manager/support/tickets', handleGetAllTickets);
  app.post('/api/manager/support/tickets/:ticketId/reply', handleStaffReply('MANAGER'));
  app.post('/api/manager/support/tickets/:ticketId/status', handleStatusUpdate('MANAGER'));

  app.get('/api/admin/support/tickets', handleGetAllTickets);
  app.post('/api/admin/support/tickets/:ticketId/reply', handleStaffReply('ADMIN'));
  app.post('/api/admin/support/tickets/:ticketId/status', handleStatusUpdate('ADMIN'));
}
