import { useCallback, useEffect, useState } from 'react';
import {
  createTeamInvitation,
  fetchTeamInvitations,
  fetchTeamMembers,
  removeTeamMember,
  resendTeamInvitationEmail,
  revokeTeamInvitation,
  updateTeamMemberRole,
} from '../services/teamService';
import type { WorkspaceRole } from '../types/auth.types';
import type {
  CreatedInvitationData,
  CreateInvitationPayload,
  InvitationItem,
  ResendInvitationEmailData,
  TeamMemberItem,
} from '../types/team.types';
import { useAuth } from './useAuth';

interface UseTeamResult {
  members: TeamMemberItem[];
  invitations: InvitationItem[];
  canManageTeam: boolean;
  isOwner: boolean;
  isLoading: boolean;
  error: string | null;
  lastCreatedInvite: CreatedInvitationData | null;
  inviteMember: (payload: CreateInvitationPayload) => Promise<CreatedInvitationData>;
  resendInviteEmail: (id: number) => Promise<ResendInvitationEmailData>;
  revokeInvite: (id: number) => Promise<boolean>;
  changeRole: (userId: number, role: WorkspaceRole) => Promise<boolean>;
  removeMember: (userId: number) => Promise<boolean>;
  refresh: () => Promise<void>;
}

export function useTeam(): UseTeamResult {
  const { activeWorkspace } = useAuth();
  const activeWorkspaceId = activeWorkspace?.id ?? null;
  const activeRole = activeWorkspace?.role;
  const canManageTeam = activeRole === 'owner' || activeRole === 'admin';
  const isOwner = activeRole === 'owner';

  const [members, setMembers] = useState<TeamMemberItem[]>([]);
  const [invitations, setInvitations] = useState<InvitationItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [lastCreatedInvite, setLastCreatedInvite] =
    useState<CreatedInvitationData | null>(null);
  const [reloadTick, setReloadTick] = useState<number>(0);

  useEffect(() => {
    if (activeWorkspaceId === null) {
      return;
    }

    let isMounted = true;

    const membersPromise = fetchTeamMembers();
    const invitesPromise = canManageTeam
      ? fetchTeamInvitations()
      : Promise.resolve<InvitationItem[]>([]);

    Promise.all([membersPromise, invitesPromise])
      .then(([memberList, inviteList]) => {
        if (!isMounted) return;
        setMembers(memberList);
        setInvitations(inviteList);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!isMounted) return;
        const message =
          err instanceof Error ? err.message : 'Failed to load team details';
        setError(message);
      })
      .finally(() => {
        if (!isMounted) return;
        setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [activeWorkspaceId, canManageTeam, reloadTick]);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [memberList, inviteList] = await Promise.all([
        fetchTeamMembers(),
        canManageTeam ? fetchTeamInvitations() : Promise.resolve<InvitationItem[]>([]),
      ]);
      setMembers(memberList);
      setInvitations(inviteList);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to load team details';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [canManageTeam]);

  const inviteMember = useCallback(
    async (payload: CreateInvitationPayload): Promise<CreatedInvitationData> => {
      const created = await createTeamInvitation(payload);
      setLastCreatedInvite(created);
      setReloadTick((prev) => prev + 1);
      return created;
    },
    []
  );

  const resendInviteEmail = useCallback(
    async (id: number): Promise<ResendInvitationEmailData> => {
      setError(null);
      try {
        const result = await resendTeamInvitationEmail(id);
        setLastCreatedInvite((prev) =>
          prev && prev.invitation.id === id ? null : prev
        );
        setReloadTick((prev) => prev + 1);
        return result;
      } catch (err) {
        setReloadTick((prev) => prev + 1);
        throw err;
      }
    },
    []
  );

  const revokeInvite = useCallback(async (id: number): Promise<boolean> => {
    setError(null);
    try {
      await revokeTeamInvitation(id);
      setReloadTick((prev) => prev + 1);
      return true;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to revoke invitation';
      setError(message);
      return false;
    }
  }, []);

  const changeRole = useCallback(
    async (userId: number, role: WorkspaceRole): Promise<boolean> => {
      setError(null);
      try {
        await updateTeamMemberRole(userId, role);
        setReloadTick((prev) => prev + 1);
        return true;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to update member role';
        setError(message);
        return false;
      }
    },
    []
  );

  const removeMember = useCallback(async (userId: number): Promise<boolean> => {
    setError(null);
    try {
      await removeTeamMember(userId);
      setReloadTick((prev) => prev + 1);
      return true;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to remove member';
      setError(message);
      return false;
    }
  }, []);

  const visibleLastInvite =
    lastCreatedInvite &&
    lastCreatedInvite.invitation.workspaceId === activeWorkspaceId
      ? lastCreatedInvite
      : null;

  return {
    members,
    invitations,
    canManageTeam,
    isOwner,
    isLoading,
    error,
    lastCreatedInvite: visibleLastInvite,
    inviteMember,
    resendInviteEmail,
    revokeInvite,
    changeRole,
    removeMember,
    refresh,
  };
}
