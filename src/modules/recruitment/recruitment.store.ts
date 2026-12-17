import { createJsonStore } from "../../core/storage.js";

export interface RecruitmentDivision {
  id: string;
  name: string;
  description: string;
  slots?: number;
  emoji?: string;
  open: boolean;
  /** Optional Discord role automatically granted when applicant is approved */
  rewardRoleId?: string;
}

export interface RecruitmentApplication {
  id: string;
  guildId: string;
  applicantId: string;
  applicantUsername: string;
  divisionId: string;
  divisionName: string;
  nicknameAge: string;
  activeHours: string;
  experience: string;
  motivation: string;
  status: "pending" | "approved" | "rejected";
  submittedAt: string;
  reviewedById?: string;
  reviewedAt?: string;
  reviewChannelId?: string;
  reviewMessageId?: string;
}

export interface RecruitmentGuildData {
  isOpen: boolean;
  introText?: string;
  reviewChannelId?: string;
  reviewerRoleId?: string;
  panelChannelId?: string;
  panelMessageId?: string;
  divisions: RecruitmentDivision[];
  applications: Record<string, RecruitmentApplication>;
  appCounter: number;
  updatedBy?: string;
  updatedAt?: string;
}

export const recruitmentStore =
  createJsonStore<RecruitmentGuildData>("recruitment");

export function getOrCreateGuildRecruitmentData(
  guildId: string,
): RecruitmentGuildData {
  return (
    recruitmentStore.get(guildId) ?? {
      isOpen: true,
      divisions: [],
      applications: {},
      appCounter: 0,
    }
  );
}
