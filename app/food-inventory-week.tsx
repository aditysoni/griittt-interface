// Food Inventory: one week's food quality, day by day. Param: monday (YYYY-MM-DD).
import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useAuth } from '../lib/auth';
import { today } from '../lib/api';
import { FoodWeek, mondayOf } from '../components/FoodInventory';

export default function FoodInventoryWeekScreen() {
  const { token } = useAuth();
  const { monday } = useLocalSearchParams<{ monday?: string }>();
  return <FoodWeek token={token} monday={monday && /^\d{4}-\d{2}-\d{2}$/.test(monday) ? monday : mondayOf(today())} />;
}
