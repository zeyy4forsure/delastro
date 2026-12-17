import { Events } from "discord.js";
import { defineEvent } from "../../../core/types.js";
import { evaluateMemberServerTag } from "../tagrole.service.js";
import { tagRoleStore } from "../tagrole.store.js";

export const tagRoleUserUpdateEvent = defineEvent({
  name: Events.UserUpdate,
  async execute(ctx, oldUser, newUser) {
    if (newUser.bot) return;

    const oldPg = oldUser.primaryGuild;
    const newPg = newUser.primaryGuild;
    const changed =
      oldPg?.identityGuildId !== newPg?.identityGuildId ||
      oldPg?.identityEnabled !== newPg?.identityEnabled;
    if (!changed) return;

    for (const guild of ctx.client.guilds.cache.values()) {
      const data = tagRoleStore.get(guild.id);
      if (!data || !data.enabled || !data.roleId) continue;

      const member =
        guild.members.cache.get(newUser.id) ??
        (await guild.members.fetch(newUser.id).catch(() => null));
      if (!member) continue;

      await evaluateMemberServerTag(member, ctx, { announce: true });
    }
  },
});

export const tagRoleMemberUpdateEvent = defineEvent({
  name: Events.GuildMemberUpdate,
  async execute(ctx, _oldMember, newMember) {
    if (newMember.user.bot) return;
    const data = tagRoleStore.get(newMember.guild.id);
    if (!data || !data.enabled || !data.roleId) return;

    await evaluateMemberServerTag(newMember, ctx, { announce: true });
  },
});

export const tagRoleMemberAddEvent = defineEvent({
  name: Events.GuildMemberAdd,
  async execute(ctx, member) {
    if (member.user.bot) return;
    const data = tagRoleStore.get(member.guild.id);
    if (!data || !data.enabled || !data.roleId) return;

    await evaluateMemberServerTag(member, ctx, { announce: true });
  },
});
