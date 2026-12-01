import { createFreshStudioAssistant, getActiveStudioModules } from './studio-modules.mjs';
import { needsStudioSetup } from './studio-onboarding.mjs';

export const WORKSPACE_PRESETS = ['none', 'chat', 'support', 'tickets'];

export function needsWorkspaceWelcome(business, userId) {
  if (!needsStudioSetup(business, userId) || business.onboarding?.initialChoice) return false;
  const widgets = business.chatWidgets || [];
  if (widgets.length > 1) return false;
  const assistant = widgets[0]?.assistantConfig || business.chatAssistantConfig;
  return assistant?.setupCompleted === false && assistant.studio?.version === 1
    && !assistant.studio.added?.length && !assistant.studio.configured?.length;
}

export function buildWorkspacePreset(preset, assistant = {}, settings = {}) {
  if (!WORKSPACE_PRESETS.includes(preset)) throw new Error('Invalid workspace preset');
  const support = preset === 'support' || preset === 'tickets';
  const tickets = preset === 'tickets';
  const fresh = createFreshStudioAssistant(assistant);
  return {
    assistant: {
      ...fresh, enabled: preset !== 'none', humanSupportEnabled: support,
      studio: { ...fresh.studio, added: [...(support ? ['support'] : []), ...(tickets ? ['tickets'] : [])] },
      integrations: { ...fresh.integrations, replyToQuestions: preset !== 'none', handoffToHuman: support, createSupportTickets: tickets },
    },
    settings: { ...settings, tasksEnabled: tickets, reviewsEnabled: false,
      ticket: { ...settings.ticket, mode: tickets ? 'on-demand' : 'off', allowVisitorCreation: tickets, showTeamTasksToVisitors: tickets } },
  };
}

export function getWorkspaceFeatures(widget) {
  if (!widget) return { chat: false, support: false, tickets: false, reviews: false };
  const assistant = widget.assistantConfig || {};
  const settings = widget.config?.settings || {};
  const active = getActiveStudioModules(assistant, settings);
  return {
    chat: true,
    support: active.includes('support') && assistant.humanSupportEnabled === true,
    tickets: settings.tasksEnabled === true || (active.includes('tickets') && assistant.integrations?.createSupportTickets === true),
    reviews: active.includes('reviews') && settings.reviewsEnabled === true,
  };
}
