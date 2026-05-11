function nowIsoString() {
  return new Date().toISOString();
}

export async function setConversationPlacingOrder(supabase, conversationId) {
  if (!supabase || !conversationId) {
    return false;
  }

  const { error } = await supabase
    .from('conversations')
    .update({
      state: 'PLACING_ORDER',
      state_expires_at: null,
      updated_at: nowIsoString(),
    })
    .eq('id', conversationId);

  return !error;
}

export async function restoreConversationWaitingPaymentIfPending(supabase, conversationId, orderId) {
  if (!supabase || !conversationId || !orderId) {
    return false;
  }

  const { data: order, error: orderError } = await supabase
    .from('orders')
    .select('status')
    .eq('id', orderId)
    .single();

  if (orderError || !order || order.status !== 'payment_pending') {
    return false;
  }

  const { error } = await supabase
    .from('conversations')
    .update({
      state: 'WAITING_PAYMENT',
      state_expires_at: null,
      updated_at: nowIsoString(),
    })
    .eq('id', conversationId);

  return !error;
}
