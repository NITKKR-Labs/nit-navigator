import { api, type ChannelView, type ListingView, type MessageView } from "@nav/contracts";
import { hasRole, plainText } from "@nav/core";
import { and, eq, schema, sql, type DbOrTx } from "@nav/db";
import { makeFilePublic, notifyUsers, publish, syncDerivedChannels } from "@nav/server";
import { audit, requireActor, requireStaff, type Ctx, type SessionActor } from "../context";
import { badRequest, forbidden, must, notFound } from "../http";
import { implement } from "../route";
import { inList, likeTerm } from "../sqlh";
import { fileUrls, isoReq, userMini, userMinis } from "../views";
import { isClubCoordinator } from "./events";

// ───────────── channels ─────────────

async function membership(db: DbOrTx, channelId: string, userId: string) {
  const [m] = await db
    .select()
    .from(schema.channelMembers)
    .where(and(eq(schema.channelMembers.channelId, channelId), eq(schema.channelMembers.userId, userId)))
    .limit(1);
  return m ?? null;
}

async function channelFor(ctx: Ctx, channelId: string) {
  const a = requireActor(ctx);
  const [c] = await ctx.db.select().from(schema.channels).where(eq(schema.channels.id, channelId)).limit(1);
  const channel = must(c, "Channel");
  const m = await membership(ctx.db, channelId, a.id);
  if (!m && !hasRole(a, "super_admin")) throw notFound("Channel");
  const isMod = m?.role === "moderator" || hasRole(a, "super_admin");
  return { a, channel, member: m, isMod, canPost: Boolean(m) && (!channel.isReadOnly || isMod) };
}

async function channelViews(db: DbOrTx, a: SessionActor, ids: string[]): Promise<ChannelView[]> {
  if (!ids.length) return [];
  const rows = await db.execute<{
    id: string;
    slug: string;
    kind: string;
    name: string;
    description: string | null;
    is_read_only: boolean;
    member_count: number;
    my_role: "member" | "moderator" | null;
    muted_until: Date | null;
    unread: number;
    last_id: number | null;
    last_body: string | null;
    last_author: string | null;
    last_at: Date | null;
    peer_id: string | null;
  }>(sql`
    select c.id, c.slug, c.kind, c.name, c.description, c.is_read_only,
      (select count(*) from channel_members x where x.channel_id = c.id)::int as member_count,
      cm.role::text as my_role, cm.muted_until,
      (select count(*) from messages m where m.channel_id = c.id and m.id > coalesce(cm.last_read_message_id, 0)
         and m.author_id <> ${a.id} and m.deleted_at is null and m.reply_to_id is null)::int as unread,
      lm.id as last_id, lm.body as last_body, lu.name as last_author, lm.created_at as last_at,
      case when c.kind = 'dm' then (select x.user_id from channel_members x where x.channel_id = c.id and x.user_id <> ${a.id} limit 1) end as peer_id
    from channels c
    left join channel_members cm on cm.channel_id = c.id and cm.user_id = ${a.id}
    left join lateral (select id, body, author_id, created_at from messages m where m.channel_id = c.id and m.deleted_at is null and m.reply_to_id is null order by id desc limit 1) lm on true
    left join users lu on lu.id = lm.author_id
    where c.id in ${inList(ids)}
    order by coalesce(lm.created_at, c.created_at) desc`);
  const peers = await userMinis(db, rows.map((r) => r.peer_id));
  return rows.map((r) => {
    const isMod = r.my_role === "moderator" || hasRole(a, "super_admin");
    const peer = r.peer_id ? (peers.get(r.peer_id) ?? null) : null;
    return {
      id: r.id,
      slug: r.slug,
      kind: r.kind,
      name: r.kind === "dm" && peer ? peer.name : r.name,
      description: r.description,
      isReadOnly: r.is_read_only,
      memberCount: r.member_count,
      myRole: r.my_role,
      canPost: Boolean(r.my_role) && (!r.is_read_only || isMod),
      mutedUntil: r.muted_until ? isoReq(r.muted_until) : null,
      unreadCount: r.unread,
      lastMessage: r.last_id ? { id: Number(r.last_id), body: plainText(r.last_body ?? "", 120), authorName: r.last_author ?? "", createdAt: isoReq(r.last_at as Date) } : null,
      peer,
    };
  });
}

// ───────────── messages ─────────────

type MessageRow = typeof schema.messages.$inferSelect;

export async function messageViews(db: DbOrTx, viewer: { id: string; isMod: boolean } | null, rows: MessageRow[]): Promise<MessageView[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [authors, reactions, votes, replies] = await Promise.all([
    userMinis(db, rows.map((r) => r.authorId)),
    db.execute<{ message_id: number; emoji: string; n: number; mine: boolean }>(sql`
      select message_id, emoji, count(*)::int as n, bool_or(user_id = ${viewer?.id ?? null}) as mine
      from reactions where message_id in ${inList(ids)} group by message_id, emoji order by min(created_at)`),
    db.execute<{ message_id: number; option_index: number; n: number; mine: boolean }>(sql`
      select message_id, option_index, count(*)::int as n, bool_or(user_id = ${viewer?.id ?? null}) as mine
      from poll_votes where message_id in ${inList(ids)} group by message_id, option_index`),
    db.execute<{ reply_to_id: number; n: number }>(sql`
      select reply_to_id, count(*)::int as n from messages where reply_to_id in ${inList(ids)} and deleted_at is null group by reply_to_id`),
  ]);
  return rows.map((m) => {
    const deleted = Boolean(m.deletedAt);
    const mVotes = votes.filter((v) => Number(v.message_id) === m.id);
    const counts = m.poll ? m.poll.options.map((_, i) => mVotes.find((v) => v.option_index === i)?.n ?? 0) : [];
    const myVote = mVotes.find((v) => v.mine)?.option_index ?? null;
    return {
      id: m.id,
      channelId: m.channelId,
      author: authors.get(m.authorId) ?? { id: m.authorId, name: "Former member", avatarUrl: null, subtitle: null },
      body: deleted ? "" : m.body,
      replyToId: m.replyToId,
      replyCount: replies.find((r) => Number(r.reply_to_id) === m.id)?.n ?? 0,
      attachments: deleted ? [] : m.attachments,
      poll:
        m.poll && !deleted
          ? { question: m.poll.question, options: m.poll.options, closesAt: m.poll.closesAt ?? null, counts, myVote, total: counts.reduce((s, n) => s + n, 0) }
          : null,
      reactions: deleted ? [] : reactions.filter((r) => Number(r.message_id) === m.id).map((r) => ({ emoji: r.emoji, count: r.n, mine: r.mine })),
      pinned: m.pinned,
      editedAt: m.editedAt ? isoReq(m.editedAt) : null,
      deleted,
      createdAt: isoReq(m.createdAt),
      canEdit: !deleted && viewer?.id === m.authorId,
      canDelete: !deleted && (viewer?.id === m.authorId || Boolean(viewer?.isMod)),
    };
  });
}

async function messageFor(ctx: Ctx, id: number) {
  const [m] = await ctx.db.select().from(schema.messages).where(eq(schema.messages.id, id)).limit(1);
  const msg = must(m, "Message");
  const ch = await channelFor(ctx, msg.channelId);
  return { ...ch, msg };
}

async function broadcast(db: DbOrTx, type: "message.created" | "message.updated", msg: MessageRow) {
  const [view] = await messageViews(db, null, [msg]);
  await publish(db, `channel:${msg.channelId}`, type, view);
}

// ───────────── listings ─────────────

async function listingViews(db: DbOrTx, a: SessionActor, where: ReturnType<typeof sql>, limit = 50): Promise<ListingView[]> {
  const rows = await db.execute<{
    id: string;
    kind: ListingView["kind"];
    title: string;
    description: string;
    price: number | null;
    location: string | null;
    ride_from: string | null;
    ride_to: string | null;
    ride_at: Date | null;
    seats: number | null;
    author_id: string;
    status: "open" | "closed";
    expires_at: Date;
    created_at: Date;
  }>(sql`select * from listings l where ${where} order by l.created_at desc limit ${limit}`);
  if (!rows.length) return [];
  const photos = await db.execute<{ listing_id: string; file_id: string }>(
    sql`select listing_id, file_id from listing_photos where listing_id in ${inList(rows.map((r) => r.id))} order by sort`,
  );
  const [authors, urls] = await Promise.all([userMinis(db, rows.map((r) => r.author_id)), fileUrls(db, photos.map((p) => p.file_id))]);
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    title: r.title,
    description: r.description,
    price: r.price,
    location: r.location,
    rideFrom: r.ride_from,
    rideTo: r.ride_to,
    rideAt: r.ride_at ? isoReq(r.ride_at) : null,
    seats: r.seats,
    author: authors.get(r.author_id) ?? { id: r.author_id, name: "Student", avatarUrl: null, subtitle: null },
    photos: photos.filter((p) => p.listing_id === r.id).flatMap((p) => (urls.get(p.file_id) ? [{ fileId: p.file_id, url: urls.get(p.file_id) as string }] : [])),
    status: r.status,
    expiresAt: isoReq(r.expires_at),
    createdAt: isoReq(r.created_at),
    mine: r.author_id === a.id,
  }));
}

// ───────────── handlers ─────────────

export const communityModule = [
  implement(api.channels.mine, async (_input, ctx) => {
    const a = requireActor(ctx);
    const rows = await ctx.db.execute<{ channel_id: string }>(sql`select channel_id from channel_members where user_id = ${a.id}`);
    return channelViews(ctx.db, a, rows.map((r) => r.channel_id));
  }),

  implement(api.channels.get, async (input, ctx) => {
    const { a } = await channelFor(ctx, input.id);
    return must((await channelViews(ctx.db, a, [input.id]))[0]);
  }),

  implement(api.channels.create, async (input, ctx) => {
    const a = requireActor(ctx);
    if (input.clubId) {
      if (!(await isClubCoordinator(ctx.db, a, input.clubId))) throw forbidden("Only club coordinators can create club channels.");
    } else if (!hasRole(a, ["super_admin", "dept_admin", "faculty", "placement_coordinator", "hostel_warden", "class_rep", "club_coordinator"])) {
      throw forbidden("Ask a coordinator or faculty member to create a group.");
    }
    const id = await ctx.db.transaction(async (tx) => {
      const [c] = await tx
        .insert(schema.channels)
        .values({
          slug: `custom-${crypto.randomUUID().slice(0, 8)}`,
          kind: "custom",
          name: input.name,
          description: input.description ?? null,
          isReadOnly: input.isReadOnly,
          createdBy: a.id,
        })
        .returning();
      const channelId = must(c).id;
      await tx.insert(schema.channelMembers).values({ channelId, userId: a.id, role: "moderator" });
      let memberIds = input.memberIds;
      if (input.clubId) {
        const ms = await tx.execute<{ user_id: string }>(sql`select user_id from club_members where club_id = ${input.clubId}`);
        memberIds = [...memberIds, ...ms.map((m) => m.user_id)];
      }
      for (const uid of new Set(memberIds)) {
        if (uid !== a.id) await tx.insert(schema.channelMembers).values({ channelId, userId: uid }).onConflictDoNothing();
      }
      await audit(tx, a, "channel.create", "channel", channelId, { name: input.name, members: memberIds.length });
      return channelId;
    });
    return must((await channelViews(ctx.db, a, [id]))[0]);
  }),

  implement(api.channels.dm, async (input, ctx) => {
    const a = requireActor(ctx);
    if (input.userId === a.id) throw badRequest("You can't message yourself.");
    const [other] = await ctx.db.select().from(schema.users).where(eq(schema.users.id, input.userId)).limit(1);
    if (!other || other.status !== "active") throw notFound("User");
    const pair = [a.id, input.userId].sort();
    const slug = `dm-${pair[0]}-${pair[1]}`;
    const id = await ctx.db.transaction(async (tx) => {
      const [existing] = await tx.select().from(schema.channels).where(eq(schema.channels.slug, slug)).limit(1);
      if (existing) return existing.id;
      const [c] = await tx.insert(schema.channels).values({ slug, kind: "dm", name: "Direct message", createdBy: a.id }).returning();
      const channelId = must(c).id;
      await tx.insert(schema.channelMembers).values([
        { channelId, userId: a.id },
        { channelId, userId: input.userId },
      ]);
      return channelId;
    });
    return must((await channelViews(ctx.db, a, [id]))[0]);
  }),

  implement(api.channels.messages, async (input, ctx) => {
    const { a, isMod } = await channelFor(ctx, input.id);
    const rows = await ctx.db
      .select()
      .from(schema.messages)
      .where(
        and(
          eq(schema.messages.channelId, input.id),
          sql`${schema.messages.replyToId} is null`,
          input.before ? sql`${schema.messages.id} < ${input.before}` : undefined,
          input.after ? sql`${schema.messages.id} > ${input.after}` : undefined,
        ),
      )
      .orderBy(sql`${schema.messages.id} desc`)
      .limit(input.limit);
    // Newest first; the app renders an inverted list.
    return messageViews(ctx.db, { id: a.id, isMod }, rows);
  }),

  implement(api.channels.thread, async (input, ctx) => {
    const { a, isMod, msg } = await messageFor(ctx, input.id);
    const root = msg.replyToId ? must((await ctx.db.select().from(schema.messages).where(eq(schema.messages.id, msg.replyToId)).limit(1))[0]) : msg;
    const replies = await ctx.db
      .select()
      .from(schema.messages)
      .where(eq(schema.messages.replyToId, root.id))
      .orderBy(schema.messages.id);
    const views = await messageViews(ctx.db, { id: a.id, isMod }, [root, ...replies]);
    return { root: must(views[0]), replies: views.slice(1) };
  }),

  implement(api.channels.send, async (input, ctx) => {
    const { a, channel, canPost, isMod } = await channelFor(ctx, input.id);
    if (!canPost) throw forbidden(channel.isReadOnly ? "Only moderators can post here." : "You're not a member of this channel.");
    if (input.replyToId) {
      const [parent] = await ctx.db.select().from(schema.messages).where(eq(schema.messages.id, input.replyToId)).limit(1);
      if (!parent || parent.channelId !== channel.id) throw badRequest("You can only reply in the same channel.");
      if (parent.replyToId) input.replyToId = parent.replyToId; // threads are one level deep
    }
    for (const att of input.attachments) {
      const [f] = await ctx.db.select().from(schema.files).where(eq(schema.files.id, att.fileId)).limit(1);
      if (!f || f.ownerId !== a.id || f.status !== "ready") throw badRequest(`Attachment "${att.name}" isn't uploaded yet.`);
    }
    const msg = await ctx.db.transaction(async (tx) => {
      const [m] = await tx
        .insert(schema.messages)
        .values({
          channelId: channel.id,
          authorId: a.id,
          body: input.body.trim(),
          replyToId: input.replyToId ?? null,
          attachments: input.attachments,
          poll: input.poll ? { question: input.poll.question, options: input.poll.options, closesAt: input.poll.closesAt ?? undefined } : null,
        })
        .returning();
      const message = must(m);
      await tx.update(schema.channels).set({ lastMessageAt: message.createdAt }).where(eq(schema.channels.id, channel.id));
      await tx
        .update(schema.channelMembers)
        .set({ lastReadMessageId: message.id })
        .where(and(eq(schema.channelMembers.channelId, channel.id), eq(schema.channelMembers.userId, a.id)));
      await broadcast(tx, "message.created", message);
      // Push only where it matters: DMs, and announcement channels. Group chat stays in-app.
      if (channel.kind === "dm" || channel.isReadOnly) {
        const recipients = await tx.execute<{ user_id: string }>(sql`
          select user_id from channel_members where channel_id = ${channel.id} and user_id <> ${a.id}
          and (muted_until is null or muted_until < now())`);
        await notifyUsers(tx, recipients.map((r) => r.user_id), {
          kind: channel.kind === "dm" ? "chat.dm" : "chat.announcement",
          title: channel.kind === "dm" ? a.name : channel.name,
          body: plainText(message.body || (message.poll ? `Poll: ${message.poll.question}` : "Sent an attachment"), 140),
          data: { route: `/chat/${channel.id}`, category: "chat" },
        });
      }
      return message;
    });
    return must((await messageViews(ctx.db, { id: a.id, isMod }, [msg]))[0]);
  }),

  implement(api.channels.edit, async (input, ctx) => {
    const { a, isMod, msg } = await messageFor(ctx, input.id);
    if (msg.authorId !== a.id) throw forbidden("You can only edit your own messages.");
    if (msg.deletedAt) throw badRequest("This message was deleted.");
    const [m] = await ctx.db.transaction(async (tx) => {
      const r = await tx.update(schema.messages).set({ body: input.body, editedAt: new Date() }).where(eq(schema.messages.id, msg.id)).returning();
      await broadcast(tx, "message.updated", must(r[0]));
      return r;
    });
    return must((await messageViews(ctx.db, { id: a.id, isMod }, [must(m)]))[0]);
  }),

  implement(api.channels.delete, async (input, ctx) => {
    const { a, isMod, msg } = await messageFor(ctx, input.id);
    if (msg.authorId !== a.id && !isMod) throw forbidden();
    await ctx.db.transaction(async (tx) => {
      await tx.update(schema.messages).set({ deletedAt: new Date(), deletedBy: a.id }).where(eq(schema.messages.id, msg.id));
      await publish(tx, `channel:${msg.channelId}`, "message.deleted", { id: msg.id, channelId: msg.channelId });
      if (msg.authorId !== a.id) await audit(tx, a, "message.remove", "message", msg.id, { channelId: msg.channelId });
    });
    return { ok: true };
  }),

  implement(api.channels.pin, async (input, ctx) => {
    const { isMod, msg } = await messageFor(ctx, input.id);
    if (!isMod) throw forbidden("Only moderators can pin messages.");
    await ctx.db.transaction(async (tx) => {
      const [m] = await tx.update(schema.messages).set({ pinned: input.pinned }).where(eq(schema.messages.id, msg.id)).returning();
      await broadcast(tx, "message.updated", must(m));
    });
    return { ok: true };
  }),

  implement(api.channels.react, async (input, ctx) => {
    const { a, isMod, msg, member } = await messageFor(ctx, input.id);
    if (!member) throw forbidden();
    await ctx.db.transaction(async (tx) => {
      const del = await tx
        .delete(schema.reactions)
        .where(and(eq(schema.reactions.messageId, msg.id), eq(schema.reactions.userId, a.id), eq(schema.reactions.emoji, input.emoji)))
        .returning();
      if (!del.length) await tx.insert(schema.reactions).values({ messageId: msg.id, userId: a.id, emoji: input.emoji });
      await broadcast(tx, "message.updated", msg);
    });
    return must((await messageViews(ctx.db, { id: a.id, isMod }, [msg]))[0]);
  }),

  implement(api.channels.vote, async (input, ctx) => {
    const { a, isMod, msg, member } = await messageFor(ctx, input.id);
    if (!member) throw forbidden();
    if (!msg.poll) throw badRequest("This message has no poll.");
    if (input.optionIndex >= msg.poll.options.length) throw badRequest("No such option.");
    if (msg.poll.closesAt && new Date(msg.poll.closesAt) < new Date()) throw badRequest("This poll has closed.");
    await ctx.db.transaction(async (tx) => {
      await tx
        .insert(schema.pollVotes)
        .values({ messageId: msg.id, userId: a.id, optionIndex: input.optionIndex })
        .onConflictDoUpdate({ target: [schema.pollVotes.messageId, schema.pollVotes.userId], set: { optionIndex: input.optionIndex, createdAt: new Date() } });
      await broadcast(tx, "message.updated", msg);
    });
    return must((await messageViews(ctx.db, { id: a.id, isMod }, [msg]))[0]);
  }),

  implement(api.channels.markRead, async (input, ctx) => {
    const { a } = await channelFor(ctx, input.id);
    await ctx.db.execute(sql`
      update channel_members set last_read_message_id = greatest(coalesce(last_read_message_id, 0), ${input.messageId})
      where channel_id = ${input.id} and user_id = ${a.id}`);
    return { ok: true };
  }),

  implement(api.channels.mute, async (input, ctx) => {
    const { a } = await channelFor(ctx, input.id);
    await ctx.db
      .update(schema.channelMembers)
      .set({ mutedUntil: input.until ? new Date(input.until) : null })
      .where(and(eq(schema.channelMembers.channelId, input.id), eq(schema.channelMembers.userId, a.id)));
    return { ok: true };
  }),

  implement(api.channels.members, async (input, ctx) => {
    await channelFor(ctx, input.id);
    const rows = await ctx.db.execute<{ user_id: string; role: "member" | "moderator" }>(sql`
      select cm.user_id, cm.role from channel_members cm join users u on u.id = cm.user_id
      where cm.channel_id = ${input.id} order by cm.role desc, u.name limit 1000`);
    const minis = await userMinis(ctx.db, rows.map((r) => r.user_id));
    return rows.flatMap((r) => (minis.get(r.user_id) ? [{ user: minis.get(r.user_id) as NonNullable<ReturnType<typeof minis.get>>, role: r.role }] : []));
  }),

  implement(api.channels.pinned, async (input, ctx) => {
    const { a, isMod } = await channelFor(ctx, input.id);
    const rows = await ctx.db
      .select()
      .from(schema.messages)
      .where(and(eq(schema.messages.channelId, input.id), eq(schema.messages.pinned, true), sql`${schema.messages.deletedAt} is null`))
      .orderBy(sql`${schema.messages.id} desc`)
      .limit(50);
    return messageViews(ctx.db, { id: a.id, isMod }, rows);
  }),

  implement(api.channels.search, async (input, ctx) => {
    const a = requireActor(ctx);
    const rows = await ctx.db
      .select()
      .from(schema.messages)
      .where(
        and(
          sql`${schema.messages.deletedAt} is null`,
          sql`${schema.messages.channelId} in (select channel_id from channel_members where user_id = ${a.id})`,
          input.channelId ? eq(schema.messages.channelId, input.channelId) : undefined,
          sql`to_tsvector('english', ${schema.messages.body}) @@ websearch_to_tsquery('english', ${input.q})`,
        ),
      )
      .orderBy(sql`${schema.messages.id} desc`)
      .limit(50);
    return messageViews(ctx.db, { id: a.id, isMod: false }, rows);
  }),

  // ───────────── reports & moderation ─────────────
  implement(api.reports.create, async (input, ctx) => {
    const a = requireActor(ctx);
    await ctx.db.insert(schema.reports).values({ targetType: input.targetType, targetId: input.targetId, reporterId: a.id, reason: input.reason });
    return { ok: true };
  }),

  implement(api.reports.list, async (input, ctx) => {
    const a = requireStaff(ctx);
    const superAdmin = hasRole(a, "super_admin");
    const rows = await ctx.db.execute<{
      id: string;
      target_type: "message" | "listing" | "user" | "experience";
      target_id: string;
      reason: string;
      reporter_id: string;
      status: "open" | "actioned" | "dismissed";
      resolution: string | null;
      created_at: Date;
      preview: string | null;
    }>(sql`
      select r.*, case r.target_type
        when 'message' then (select body from messages where id::text = r.target_id)
        when 'listing' then (select title from listings where id::text = r.target_id)
        when 'experience' then (select role from experiences where id::text = r.target_id)
        when 'user' then (select name from users where id::text = r.target_id) end as preview
      from reports r
      where r.status = ${input.status}
      ${superAdmin ? sql`` : sql`and r.target_type = 'message' and exists (
        select 1 from messages m join channel_members cm on cm.channel_id = m.channel_id
        where m.id::text = r.target_id and cm.user_id = ${a.id} and cm.role = 'moderator')`}
      order by r.created_at desc limit 200`);
    const minis = await userMinis(ctx.db, rows.map((r) => r.reporter_id));
    return rows.map((r) => ({
      id: r.id,
      targetType: r.target_type,
      targetId: r.target_id,
      targetPreview: r.preview ? plainText(r.preview, 200) : null,
      reason: r.reason,
      reporter: minis.get(r.reporter_id) ?? { id: r.reporter_id, name: "Member", avatarUrl: null, subtitle: null },
      status: r.status,
      resolution: r.resolution,
      createdAt: isoReq(r.created_at),
    }));
  }),

  implement(api.reports.resolve, async (input, ctx) => {
    const a = requireStaff(ctx);
    const [r] = await ctx.db.select().from(schema.reports).where(eq(schema.reports.id, input.id)).limit(1);
    const report = must(r, "Report");
    if (!hasRole(a, "super_admin")) {
      if (report.targetType !== "message") throw forbidden();
      const [ok] = await ctx.db.execute<{ ok: boolean }>(sql`select exists(
        select 1 from messages m join channel_members cm on cm.channel_id = m.channel_id
        where m.id::text = ${report.targetId} and cm.user_id = ${a.id} and cm.role = 'moderator') as ok`);
      if (!ok?.ok) throw forbidden();
    }
    await ctx.db.transaction(async (tx) => {
      if (input.action === "remove_content") {
        if (report.targetType === "message") {
          const [m] = await tx
            .update(schema.messages)
            .set({ deletedAt: new Date(), deletedBy: a.id })
            .where(eq(schema.messages.id, Number(report.targetId)))
            .returning();
          if (m) await publish(tx, `channel:${m.channelId}`, "message.deleted", { id: m.id, channelId: m.channelId });
        } else if (report.targetType === "listing") {
          await tx.update(schema.listings).set({ status: "closed" }).where(eq(schema.listings.id, report.targetId));
        } else if (report.targetType === "experience") {
          await tx.delete(schema.experiences).where(eq(schema.experiences.id, report.targetId));
        } else if (report.targetType === "user") {
          await tx.update(schema.users).set({ status: "disabled" }).where(eq(schema.users.id, report.targetId));
        }
      }
      await tx
        .update(schema.reports)
        .set({ status: input.action === "dismiss" ? "dismissed" : "actioned", handledBy: a.id, handledAt: new Date(), resolution: input.resolution ?? null })
        .where(and(eq(schema.reports.targetType, report.targetType), eq(schema.reports.targetId, report.targetId), eq(schema.reports.status, "open")));
      await audit(tx, a, `report.${input.action}`, report.targetType, report.targetId, { reportId: report.id });
    });
    return { ok: true };
  }),

  implement(api.admin.syncChannels, async (_input, ctx) => {
    const a = requireActor(ctx);
    if (!hasRole(a, "super_admin")) throw forbidden();
    return ctx.db.transaction(async (tx) => {
      const r = await syncDerivedChannels(tx);
      await audit(tx, a, "channels.sync", "channel", null, r);
      return r;
    });
  }),

  // ───────────── listings ─────────────
  implement(api.listings.list, async (input, ctx) => {
    const a = requireActor(ctx);
    const conds = [input.mine ? sql`l.author_id = ${a.id}` : sql`l.status = 'open' and l.expires_at > now()`];
    if (input.kind) conds.push(sql`l.kind = ${input.kind}`);
    if (input.q) conds.push(sql`(l.title ilike ${likeTerm(input.q)} or to_tsvector('english', l.title || ' ' || l.description) @@ websearch_to_tsquery('english', ${input.q}))`);
    return listingViews(ctx.db, a, sql.join(conds, sql` and `), input.limit);
  }),

  implement(api.listings.get, async (input, ctx) => {
    const a = requireActor(ctx);
    return must((await listingViews(ctx.db, a, sql`l.id = ${input.id}`))[0], "Listing");
  }),

  implement(api.listings.create, async (input, ctx) => {
    const a = requireActor(ctx);
    if (input.kind === "ride" && (!input.rideFrom || !input.rideTo || !input.rideAt)) throw badRequest("A ride needs from, to and departure time.");
    const id = await ctx.db.transaction(async (tx) => {
      const [l] = await tx
        .insert(schema.listings)
        .values({
          kind: input.kind,
          title: input.title,
          description: input.description,
          price: input.price ?? null,
          location: input.location ?? null,
          rideFrom: input.rideFrom ?? null,
          rideTo: input.rideTo ?? null,
          rideAt: input.rideAt ? new Date(input.rideAt) : null,
          seats: input.seats ?? null,
          authorId: a.id,
          expiresAt: new Date(Date.now() + input.expiresInDays * 86400_000),
        })
        .returning();
      const listingId = must(l).id;
      for (const [i, fid] of input.photoFileIds.entries()) {
        const [f] = await tx.select().from(schema.files).where(eq(schema.files.id, fid)).limit(1);
        if (!f || f.ownerId !== a.id || f.status !== "ready" || !f.mime.startsWith("image/")) throw badRequest("Upload photos before posting.");
        await makeFilePublic(f);
        await tx.update(schema.files).set({ visibility: "public" }).where(eq(schema.files.id, fid));
        await tx.insert(schema.listingPhotos).values({ listingId, fileId: fid, sort: i });
      }
      return listingId;
    });
    return must((await listingViews(ctx.db, a, sql`l.id = ${id}`))[0]);
  }),

  implement(api.listings.close, async (input, ctx) => {
    const a = requireActor(ctx);
    const [l] = await ctx.db.select().from(schema.listings).where(eq(schema.listings.id, input.id)).limit(1);
    const listing = must(l, "Listing");
    if (listing.authorId !== a.id && !hasRole(a, "super_admin")) throw forbidden();
    await ctx.db.update(schema.listings).set({ status: "closed" }).where(eq(schema.listings.id, listing.id));
    return { ok: true };
  }),
];

export { userMini };
