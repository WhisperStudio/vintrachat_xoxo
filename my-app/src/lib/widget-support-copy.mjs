export const supportCopy = {
  ticket: 'Describe your request in the form and send it when you are ready.',
  review: 'You can leave feedback in the form.',
  request: 'I would like to speak to a team member.',
  contact: 'Enter your contact details to send your request to the team.',
  queued: 'Your request has been sent. A team member will reply here when available.',
  accepted: 'A team member has taken over the conversation.',
  returned: 'The chat has been returned to the AI assistant.',
};

// Also used in the standalone widget. Only localize known service messages.
export function supportMessageText(message, copy, translate) {
  const { role, text } = message;
  if (role === 'system') {
    if (text === copy.accepted || text === 'The chat has been handed over to human support.' ||
        /^(?:Du har tatt over samtalen|You have taken over (?:the|this) conversation)[.!]?$/i.test(text.trim())) {
      return translate(copy.accepted);
    }
    if (text === copy.returned) return translate(copy.returned);
  }
  if (role === 'assistant' && (text === copy.contact || text === copy.queued || text === copy.ticket || text === copy.review)) return translate(text);
  return text;
}
