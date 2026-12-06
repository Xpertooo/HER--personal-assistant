import type {
  ActivePartnerLinkSummary,
  ConsentRow,
  HugLogRow,
  LoveMessageRow,
  LoveMomentRow,
  LovePhotoRow,
  OpenWhenLetterRow,
  PartnerLinkRow,
  PendingPartnerInvite,
  RelationshipInfoRow,
} from '@/lib/database.types';
import { formatDbError, requireAuthedContext, type ServiceResult } from './common';

export interface LoveSpaceBundle {
  messages: LoveMessageRow[];
  letters: OpenWhenLetterRow[];
  moments: LoveMomentRow[];
  photos: LovePhotoRow[];
  hugs: HugLogRow[];
  relationshipDates: {
    anniversary_date: string | null;
    next_meeting_date: string | null;
  } | null;
}

export interface PartnerShareSyncResult {
  consent: ConsentRow;
  updatedLinks: PartnerLinkRow[];
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function listOwnerPartnerLinks(): Promise<ServiceResult<PartnerLinkRow[]>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('partner_links')
      .select('*')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false });
    if (error) return { data: null, error: formatDbError(error) };
    return { data: (data ?? []) as PartnerLinkRow[], error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function invitePartnerWithConsent(
  partnerEmail: string,
  explicitConsent: boolean
): Promise<ServiceResult<PartnerLinkRow>> {
  try {
    if (!explicitConsent) {
      return {
        data: null,
        error: 'Explicit consent is required before inviting a partner to your Love space.',
      };
    }
    const { client, userId, email } = await requireAuthedContext();
    const normalized = partnerEmail.trim().toLowerCase();
    if (!EMAIL_RE.test(normalized)) {
      return { data: null, error: 'Please enter a valid partner email address.' };
    }
    if (email && email === normalized) {
      return { data: null, error: 'You cannot invite your own email address.' };
    }

    const now = new Date().toISOString();

    const { error: consentErr } = await client.from('consents').upsert(
      { user_id: userId, kind: 'partner_share', granted: true, granted_at: now },
      { onConflict: 'user_id,kind' }
    );
    if (consentErr) return { data: null, error: formatDbError(consentErr) };

    const { data, error } = await client
      .from('partner_links')
      .upsert(
        {
          user_id: userId,
          partner_email: normalized,
          partner_user_id: null,
          status: 'pending',
          share_love_content: true,
          invited_by_consent_at: now,
          revoked_at: null,
          revoked_by: null,
        },
        { onConflict: 'user_id,partner_email' }
      )
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };

    await client
      .from('profiles')
      .update({ partner_email: normalized })
      .eq('id', userId);

    return { data: data as PartnerLinkRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

/**
 * Synchronizes Profile's `partner_share` consent record with `partner_links.share_love_content`
 * for any active/pending owner link.
 *
 * Fail-closed ordering:
 * - Disabling sharing updates `partner_links.share_love_content = false` FIRST so RLS and partner RPCs
 *   immediately revoke partner access, then updates `consents`.
 * - Enabling sharing updates `consents.granted = true` first, then `partner_links.share_love_content = true`,
 *   rolling back `consents` if the link update fails.
 */
export async function syncPartnerSharingConsent(
  granted: boolean
): Promise<ServiceResult<PartnerShareSyncResult>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const now = new Date().toISOString();

    if (!granted) {
      const { data: linkData, error: linkErr } = await client
        .from('partner_links')
        .update({ share_love_content: false })
        .eq('user_id', userId)
        .in('status', ['pending', 'active'])
        .select('*');
      if (linkErr) return { data: null, error: formatDbError(linkErr) };

      const { data: consentData, error: consentErr } = await client
        .from('consents')
        .upsert(
          { user_id: userId, kind: 'partner_share', granted: false, granted_at: now },
          { onConflict: 'user_id,kind' }
        )
        .select('*')
        .single();
      if (consentErr) return { data: null, error: formatDbError(consentErr) };

      return {
        data: {
          consent: consentData as ConsentRow,
          updatedLinks: (linkData ?? []) as PartnerLinkRow[],
        },
        error: null,
      };
    }

    const { data: consentData, error: consentErr } = await client
      .from('consents')
      .upsert(
        { user_id: userId, kind: 'partner_share', granted: true, granted_at: now },
        { onConflict: 'user_id,kind' }
      )
      .select('*')
      .single();
    if (consentErr) return { data: null, error: formatDbError(consentErr) };

    const { data: linkData, error: linkErr } = await client
      .from('partner_links')
      .update({
        share_love_content: true,
        invited_by_consent_at: now,
      })
      .eq('user_id', userId)
      .in('status', ['pending', 'active'])
      .select('*');

    if (linkErr) {
      await client.from('consents').upsert(
        { user_id: userId, kind: 'partner_share', granted: false, granted_at: now },
        { onConflict: 'user_id,kind' }
      );
      return { data: null, error: formatDbError(linkErr) };
    }

    return {
      data: {
        consent: consentData as ConsentRow,
        updatedLinks: (linkData ?? []) as PartnerLinkRow[],
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function setPartnerSharingEnabled(
  linkId: string,
  shareLoveContent: boolean
): Promise<ServiceResult<PartnerLinkRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const now = new Date().toISOString();

    if (!shareLoveContent) {
      const { data, error } = await client
        .from('partner_links')
        .update({ share_love_content: false })
        .eq('id', linkId)
        .eq('user_id', userId)
        .select('*')
        .single();
      if (error) return { data: null, error: formatDbError(error) };

      const { error: consentErr } = await client.from('consents').upsert(
        { user_id: userId, kind: 'partner_share', granted: false, granted_at: now },
        { onConflict: 'user_id,kind' }
      );
      if (consentErr) return { data: null, error: formatDbError(consentErr) };

      return { data: data as PartnerLinkRow, error: null };
    }

    const { error: consentErr } = await client.from('consents').upsert(
      { user_id: userId, kind: 'partner_share', granted: true, granted_at: now },
      { onConflict: 'user_id,kind' }
    );
    if (consentErr) return { data: null, error: formatDbError(consentErr) };

    const { data, error } = await client
      .from('partner_links')
      .update({
        share_love_content: true,
        invited_by_consent_at: now,
      })
      .eq('id', linkId)
      .eq('user_id', userId)
      .select('*')
      .single();
    if (error) {
      await client.from('consents').upsert(
        { user_id: userId, kind: 'partner_share', granted: false, granted_at: now },
        { onConflict: 'user_id,kind' }
      );
      return { data: null, error: formatDbError(error) };
    }
    return { data: data as PartnerLinkRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function revokePartnerLink(linkId: string): Promise<ServiceResult<PartnerLinkRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const now = new Date().toISOString();

    const { data, error } = await client
      .from('partner_links')
      .update({
        status: 'revoked',
        partner_user_id: null,
        share_love_content: false,
        revoked_at: now,
        revoked_by: userId,
      })
      .eq('id', linkId)
      .eq('user_id', userId)
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };

    const { error: consentErr } = await client.from('consents').upsert(
      { user_id: userId, kind: 'partner_share', granted: false, granted_at: now },
      { onConflict: 'user_id,kind' }
    );
    if (consentErr) return { data: null, error: formatDbError(consentErr) };

    const { error: profErr } = await client
      .from('profiles')
      .update({ partner_email: null })
      .eq('id', userId);
    if (profErr) return { data: null, error: formatDbError(profErr) };

    return { data: data as PartnerLinkRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

// --- Partner-side discovery, explicit consent & scoped sharing ---

export async function listPendingInvitesForMe(): Promise<ServiceResult<PendingPartnerInvite[]>> {
  try {
    const { client } = await requireAuthedContext();
    const { data, error } = await client.rpc('partner_list_pending_invites');
    if (error) return { data: null, error: formatDbError(error) };
    return { data: (data ?? []) as PendingPartnerInvite[], error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function respondToPartnerInvite(
  linkId: string,
  accept: boolean,
  explicitConsent: boolean
): Promise<ServiceResult<'active' | 'revoked'>> {
  try {
    if (accept && !explicitConsent) {
      return {
        data: null,
        error: 'Please confirm your consent before linking to this shared Love space.',
      };
    }
    const { client } = await requireAuthedContext();
    const { data, error } = await client.rpc('partner_respond_invite', {
      p_link_id: linkId,
      p_accept: accept,
    });
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as 'active' | 'revoked', error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function getMyActivePartnerLink(): Promise<
  ServiceResult<ActivePartnerLinkSummary | null>
> {
  try {
    const { client } = await requireAuthedContext();
    const { data, error } = await client.rpc('my_partner_link');
    if (error) return { data: null, error: formatDbError(error) };
    const rows = (data ?? []) as ActivePartnerLinkSummary[];
    return { data: rows[0] ?? null, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function unlinkSelfFromPartner(): Promise<ServiceResult<boolean>> {
  try {
    const { client } = await requireAuthedContext();
    const { error } = await client.rpc('partner_unlink_self');
    if (error) return { data: null, error: formatDbError(error) };
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function partnerSubmitContent(
  kind: 'message' | 'letter' | 'moment' | 'hug' | 'photo',
  payload: Record<string, string | undefined>
): Promise<ServiceResult<string>> {
  try {
    const { client } = await requireAuthedContext();
    const { data, error } = await client.rpc('partner_submit_content', {
      p_kind: kind,
      p_payload: payload,
    });
    if (error) return { data: null, error: formatDbError(error) };
    return { data: String(data), error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

// --- Love Space Reads (works for owner's user_id OR active partner's her_user_id via RLS) ---

export async function loadLoveSpace(
  ownerUserId?: string
): Promise<ServiceResult<LoveSpaceBundle>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const targetOwnerId = ownerUserId ?? userId;
    const isOwner = targetOwnerId === userId;

    const [msgsRes, lettersRes, momentsRes, photosRes, hugsRes] = await Promise.all([
      client
        .from('love_messages')
        .select('*')
        .eq('user_id', targetOwnerId)
        .order('scheduled_date', { ascending: false }),
      client
        .from('open_when_letters')
        .select('*')
        .eq('user_id', targetOwnerId)
        .order('created_at', { ascending: false }),
      client
        .from('love_moments')
        .select('*')
        .eq('user_id', targetOwnerId)
        .order('moment_date', { ascending: false }),
      client
        .from('love_photos')
        .select('*')
        .eq('user_id', targetOwnerId)
        .order('created_at', { ascending: false }),
      client
        .from('hug_logs')
        .select('*')
        .eq('user_id', targetOwnerId)
        .order('sent_at', { ascending: false }),
    ]);

    const firstError =
      msgsRes.error || lettersRes.error || momentsRes.error || photosRes.error || hugsRes.error;
    if (firstError) {
      return { data: null, error: formatDbError(firstError) };
    }

    let relationshipDates: LoveSpaceBundle['relationshipDates'] = null;
    if (isOwner) {
      const { data: relData } = await client
        .from('relationship_info')
        .select('anniversary_date, next_meeting_date')
        .eq('user_id', userId)
        .maybeSingle();
      if (relData) {
        relationshipDates = {
          anniversary_date: relData.anniversary_date,
          next_meeting_date: relData.next_meeting_date,
        };
      }
    } else {
      const { data: relRpc } = await client.rpc('partner_get_relationship_dates');
      const rows = (relRpc ?? []) as Array<{
        anniversary_date: string | null;
        next_meeting_date: string | null;
      }>;
      if (rows[0]) {
        relationshipDates = rows[0];
      }
    }

    return {
      data: {
        messages: (msgsRes.data ?? []) as LoveMessageRow[],
        letters: (lettersRes.data ?? []) as OpenWhenLetterRow[],
        moments: (momentsRes.data ?? []) as LoveMomentRow[],
        photos: (photosRes.data ?? []) as LovePhotoRow[],
        hugs: (hugsRes.data ?? []) as HugLogRow[],
        relationshipDates,
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function addOwnerLoveMessage(
  title: string | null,
  body: string,
  scheduledDate: string
): Promise<ServiceResult<LoveMessageRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('love_messages')
      .insert({
        user_id: userId,
        title: title?.trim() || null,
        body: body.trim(),
        scheduled_date: scheduledDate,
        created_by: userId,
      })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as LoveMessageRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function markLetterOpened(letterId: string): Promise<ServiceResult<OpenWhenLetterRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('open_when_letters')
      .update({ opened: true, opened_at: new Date().toISOString() })
      .eq('id', letterId)
      .eq('user_id', userId)
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as OpenWhenLetterRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function addOwnerLoveMoment(
  title: string,
  description: string | null,
  momentDate: string
): Promise<ServiceResult<LoveMomentRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('love_moments')
      .insert({
        user_id: userId,
        title: title.trim(),
        description: description?.trim() || null,
        moment_date: momentDate,
        created_by: userId,
      })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as LoveMomentRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function sendOwnerHug(message?: string): Promise<ServiceResult<HugLogRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('hug_logs')
      .insert({
        user_id: userId,
        message: message?.trim() || null,
        created_by: userId,
      })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as HugLogRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function markLoveMessageRead(
  messageId: string
): Promise<ServiceResult<LoveMessageRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('love_messages')
      .update({ read: true, read_at: new Date().toISOString() })
      .eq('id', messageId)
      .eq('user_id', userId)
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as LoveMessageRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function deleteOwnerLoveMessage(messageId: string): Promise<ServiceResult<boolean>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { error } = await client
      .from('love_messages')
      .delete()
      .eq('id', messageId)
      .eq('user_id', userId);
    if (error) return { data: null, error: formatDbError(error) };
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function addOwnerOpenWhenLetter(
  triggerLabel: string,
  body: string
): Promise<ServiceResult<OpenWhenLetterRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('open_when_letters')
      .insert({
        user_id: userId,
        trigger_label: triggerLabel.trim(),
        body: body.trim(),
        created_by: userId,
      })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as OpenWhenLetterRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function deleteOwnerOpenWhenLetter(letterId: string): Promise<ServiceResult<boolean>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { error } = await client
      .from('open_when_letters')
      .delete()
      .eq('id', letterId)
      .eq('user_id', userId);
    if (error) return { data: null, error: formatDbError(error) };
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function deleteOwnerLoveMoment(momentId: string): Promise<ServiceResult<boolean>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { error } = await client
      .from('love_moments')
      .delete()
      .eq('id', momentId)
      .eq('user_id', userId);
    if (error) return { data: null, error: formatDbError(error) };
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function getOwnerRelationshipInfo(): Promise<
  ServiceResult<RelationshipInfoRow | null>
> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('relationship_info')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: (data as RelationshipInfoRow | null) ?? null, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function upsertRelationshipInfo(patch: {
  anniversary_date?: string | null;
  next_meeting_date?: string | null;
  comfort_message?: string | null;
  comfort_contact_name?: string | null;
  comfort_contact_phone?: string | null;
}): Promise<ServiceResult<RelationshipInfoRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('relationship_info')
      .upsert({ user_id: userId, ...patch }, { onConflict: 'user_id' })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as RelationshipInfoRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}
