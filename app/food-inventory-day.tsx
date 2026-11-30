// Food Inventory: one day's food: quality, what was eaten, the check-in answers and any note. Param: date (YYYY-MM-DD).
import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useAuth } from '../lib/auth';
import { today } from '../lib/api';
import { FoodDay } from '../components/FoodInventory';

export default function FoodInventoryDayScreen() {
  const { token, user } = useAuth();
  const { date } = useLocalSearchParams<{ date?: string }>();
  return <FoodDay token={token} userKey={user?.id ?? 'anon'} date={date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today()} />;
}
