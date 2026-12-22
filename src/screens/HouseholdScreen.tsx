import { useQuery } from '@powersync/react';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { SyncStatusBar, usePendingUploadCount } from '../components/SyncStatusBar';
import { Button, colors, Empty, LinkText, PromptModal, Row, SectionHeader, styles } from '../components/ui';
import { useAuth } from '../lib/auth';
import { useHousehold } from '../lib/household';
import { supabase } from '../lib/supabase';
import type { RootStackParamList } from '../navigation';
import { nowIso, powersync } from '../powersync/db';
import type { MemberRecord, UserRecord } from '../powersync/schema';

type Invite = { id: string; email: string; created_at: string };
type PromptKind = 'household' | 'profile' | 'invite' | null;

export default function HouseholdScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { userId, signOut } = useAuth();
  const { household, householdId, isOwner } = useHousehold();
  const pending = usePendingUploadCount();
  const [prompt, setPrompt] = useState<PromptKind>(null);
  const [invites, setInvites] = useState<Invite[] | null>(null);
  const [invitesError, setInvitesError] = useState<string | null>(null);

  const { data: members } = useQuery<MemberRecord>(
    `SELECT * FROM household_members WHERE household_id = ? ORDER BY role DESC, display_name COLLATE NOCASE`,
    [householdId ?? ''],
  );
  const { data: me } = useQuery<UserRecord>(`SELECT * FROM users WHERE id = ?`, [userId ?? '']);
  const profile = me[0];

  // Invites aren't synced to phones; the owner manages them online.
  const loadInvites = useCallback(async () => {
    if (!isOwner || !householdId) return;
    const { data, error } = await supabase
      .from('household_invites')
      .select('id, email, created_at')
      .eq('household_id', householdId)
      .eq('status', 'pending')
      .order('created_at');
    if (error) {
      setInvitesError('Connect to the internet to see and send invites.');
    } else {
      setInvitesError(null);
      setInvites(data as Invite[]);
    }
  }, [isOwner, householdId]);

  useFocusEffect(
    useCallback(() => {
      loadInvites();
    }, [loadInvites]),
  );

  const sendInvite = async (email: string) => {
    if (!householdId || !userId) return;
    const { error } = await supabase.from('household_invites').insert({
      household_id: householdId,
      email: email.toLowerCase(),
      invited_by: userId,
    });
    if (error) {
      Alert.alert(
        "Couldn't send invite",
        error.code === '23505' ? `${email} already has a pending invite.` : 'Check your internet connection and try again.',
      );
    } else {
      Alert.alert(
        'Invite saved',
        `When ${email} signs in to BinTrack with that Google account, they'll join this household. Let them know to install the app.`,
      );
    }
    loadInvites();
  };

  const revokeInvite = (invite: Invite) => {
    Alert.alert('Cancel invite?', invite.email, [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Cancel invite',
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.from('household_invites').update({ status: 'revoked' }).eq('id', invite.id);
          if (error) Alert.alert("Couldn't cancel invite", 'Check your internet connection and try again.');
          loadInvites();
        },
      },
    ]);
  };

  const removeMember = (m: MemberRecord) => {
    Alert.alert(`Remove ${m.display_name ?? 'this member'}?`, 'They will no longer see this household.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => powersync.execute(`DELETE FROM household_members WHERE id = ?`, [m.id]),
      },
    ]);
  };

  const confirmSignOut = () => {
    const warning =
      pending > 0
        ? `${pending} change${pending === 1 ? " hasn't" : "s haven't"} synced yet and will be lost. Connect to the internet first to keep them.`
        : 'Your bins stay in your household. Signing out removes the copy on this phone.';
    Alert.alert('Sign out?', warning, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => signOut() },
    ]);
  };

  const onPromptSubmit = async (value: string) => {
    const kind = prompt;
    setPrompt(null);
    if (kind === 'household' && householdId) {
      await powersync.execute(`UPDATE households SET name = ?, updated_at = ? WHERE id = ?`, [value, nowIso(), householdId]);
    } else if (kind === 'profile' && userId) {
      await powersync.execute(`UPDATE users SET display_name = ?, updated_at = ? WHERE id = ?`, [value, nowIso(), userId]);
    } else if (kind === 'invite') {
      if (!/^\S+@\S+\.\S+$/.test(value)) {
        Alert.alert('Check the email', `"${value}" doesn't look like an email address.`);
        return;
      }
      await sendInvite(value);
    }
  };

  return (
    <View style={styles.screen}>
      <SyncStatusBar />
      <ScrollView>
        <SectionHeader
          title="Household"
          right={isOwner ? <LinkText title="Rename" onPress={() => setPrompt('household')} /> : undefined}
        />
        <Row title={household?.name ?? 'My household'} subtitle={isOwner ? 'You are the owner' : 'You are a member'} />

        <SectionHeader title={`Members (${members.length})`} />
        {members.map((m) => (
          <Row
            key={m.id}
            title={`${m.display_name ?? 'Unnamed'}${m.user_id === userId ? ' (you)' : ''}`}
            subtitle={m.role === 'owner' ? 'Owner' : 'Member'}
            right={
              isOwner && m.user_id !== userId ? (
                <LinkText title="Remove" danger onPress={() => removeMember(m)} />
              ) : undefined
            }
          />
        ))}

        {isOwner ? (
          <>
            <SectionHeader title="Invites" right={<LinkText title="+ Invite" onPress={() => setPrompt('invite')} />} />
            {invitesError ? <Empty text={invitesError} /> : null}
            {!invitesError && invites?.length === 0 ? (
              <Empty text="No pending invites. Invite family members by their Google email." />
            ) : null}
            {invites?.map((inv) => (
              <Row
                key={inv.id}
                title={inv.email}
                subtitle="Pending: joins on first sign-in"
                right={<LinkText title="Cancel" danger onPress={() => revokeInvite(inv)} />}
              />
            ))}
          </>
        ) : null}

        <SectionHeader title="Organize" />
        <Row title="Categories" subtitle="Group items, like Holiday or Camping" onPress={() => navigation.navigate('Categories')} />

        <SectionHeader title="You" right={<LinkText title="Edit name" onPress={() => setPrompt('profile')} />} />
        <Row title={profile?.display_name ?? 'No name set'} subtitle={profile?.email ?? undefined} />

        <View style={{ padding: 16, marginTop: 16 }}>
          <Button title="Sign out" variant="secondary" onPress={confirmSignOut} />
          <Text style={{ color: colors.muted, fontSize: 12, textAlign: 'center', marginTop: 16 }}>BinTrack V1</Text>
        </View>
      </ScrollView>

      <PromptModal
        visible={prompt !== null}
        title={prompt === 'household' ? 'Household name' : prompt === 'profile' ? 'Your name' : 'Invite by Google email'}
        initialValue={prompt === 'household' ? (household?.name ?? '') : prompt === 'profile' ? (profile?.display_name ?? '') : ''}
        placeholder={prompt === 'invite' ? 'name@gmail.com' : undefined}
        keyboardType={prompt === 'invite' ? 'email-address' : undefined}
        confirmLabel={prompt === 'invite' ? 'Invite' : 'Save'}
        onClose={() => setPrompt(null)}
        onSubmit={onPromptSubmit}
      />
    </View>
  );
}
