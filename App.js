import React, { useState, useEffect } from 'react';
import {
  StyleSheet, Text, View, TextInput, TouchableOpacity,
  FlatList, Alert, KeyboardAvoidingView, Platform, SafeAreaView
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = '@timekeeper_entries';
const TABS = ['Entries', 'Daily', 'Weekly', 'Monthly'];

function parseMinutes(timeStr) {
  const [h, m] = timeStr.split(':').map(Number);
  return h * 60 + m;
}

function calcHours(startTime, endTime) {
  const start = parseMinutes(startTime);
  let end = parseMinutes(endTime);
  if (end <= start) end += 24 * 60; // overnight shift
  return (end - start) / 60;
}

function formatHours(hours) {
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  return `${h}h ${m.toString().padStart(2, '0')}m`;
}

function getWeekKey(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(d);
  monday.setDate(diff);
  return monday.toISOString().split('T')[0];
}

function getWeekLabel(dateStr) {
  const key = getWeekKey(dateStr);
  const monday = new Date(key + 'T12:00:00');
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const fmt = (d) => `${(d.getMonth() + 1)}/${d.getDate()}`;
  return `${fmt(monday)} – ${fmt(sunday)}/${sunday.getFullYear()}`;
}

function getMonthKey(dateStr) {
  return dateStr.substring(0, 7);
}

function getMonthLabel(key) {
  const [year, month] = key.split('-');
  const names = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${names[parseInt(month) - 1]} ${year}`;
}

function validateForm({ jobName, date, startTime, endTime }) {
  if (!jobName.trim()) return 'Job name is required.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Date must be YYYY-MM-DD.';
  if (!/^\d{2}:\d{2}$/.test(startTime)) return 'Start time must be HH:MM.';
  if (!/^\d{2}:\d{2}$/.test(endTime)) return 'End time must be HH:MM.';
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  if (sh > 23 || sm > 59) return 'Invalid start time.';
  if (eh > 23 || em > 59) return 'Invalid end time.';
  if (isNaN(new Date(date + 'T12:00:00').getTime())) return 'Invalid date.';
  return null;
}

export default function App() {
  const [entries, setEntries] = useState([]);
  const [activeTab, setActiveTab] = useState('Entries');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    jobName: '',
    date: new Date().toISOString().split('T')[0],
    startTime: '',
    endTime: '',
  });

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then(stored => {
      if (stored) setEntries(JSON.parse(stored));
    });
  }, []);

  function persist(next) {
    setEntries(next);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }

  function addEntry() {
    const error = validateForm(form);
    if (error) { Alert.alert('Invalid Input', error); return; }
    const hours = calcHours(form.startTime, form.endTime);
    const entry = {
      id: Date.now().toString(),
      jobName: form.jobName.trim(),
      date: form.date,
      startTime: form.startTime,
      endTime: form.endTime,
      hours,
    };
    const next = [entry, ...entries].sort((a, b) =>
      b.date !== a.date ? b.date.localeCompare(a.date) : b.startTime.localeCompare(a.startTime)
    );
    persist(next);
    setForm({ jobName: '', date: new Date().toISOString().split('T')[0], startTime: '', endTime: '' });
    setShowForm(false);
  }

  function deleteEntry(id) {
    Alert.alert('Delete Entry', 'Remove this time entry?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => persist(entries.filter(e => e.id !== id)) },
    ]);
  }

  function getDailySummary() {
    const map = {};
    entries.forEach(e => {
      if (!map[e.date]) map[e.date] = { key: e.date, label: e.date, hours: 0, jobs: new Set() };
      map[e.date].hours += e.hours;
      map[e.date].jobs.add(e.jobName);
    });
    return Object.values(map)
      .sort((a, b) => b.key.localeCompare(a.key))
      .map(d => ({ ...d, jobs: [...d.jobs].join(', ') }));
  }

  function getWeeklySummary() {
    const map = {};
    entries.forEach(e => {
      const key = getWeekKey(e.date);
      if (!map[key]) map[key] = { key, label: getWeekLabel(e.date), hours: 0, jobs: new Set() };
      map[key].hours += e.hours;
      map[key].jobs.add(e.jobName);
    });
    return Object.values(map)
      .sort((a, b) => b.key.localeCompare(a.key))
      .map(d => ({ ...d, jobs: [...d.jobs].join(', ') }));
  }

  function getMonthlySummary() {
    const map = {};
    entries.forEach(e => {
      const key = getMonthKey(e.date);
      if (!map[key]) map[key] = { key, label: getMonthLabel(key), hours: 0, jobs: new Set() };
      map[key].hours += e.hours;
      map[key].jobs.add(e.jobName);
    });
    return Object.values(map)
      .sort((a, b) => b.key.localeCompare(a.key))
      .map(d => ({ ...d, jobs: [...d.jobs].join(', ') }));
  }

  function renderEntryItem({ item }) {
    return (
      <View style={styles.card}>
        <View style={styles.cardRow}>
          <Text style={styles.jobName} numberOfLines={1}>{item.jobName}</Text>
          <Text style={styles.hoursText}>{formatHours(item.hours)}</Text>
        </View>
        <View style={styles.cardRow}>
          <Text style={styles.metaText}>{item.date}  {item.startTime} – {item.endTime}</Text>
          <TouchableOpacity onPress={() => deleteEntry(item.id)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={styles.deleteBtn}>✕</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  function renderSummaryItem({ item }) {
    return (
      <View style={styles.card}>
        <View style={styles.cardRow}>
          <Text style={styles.summaryLabel}>{item.label}</Text>
          <Text style={styles.hoursText}>{formatHours(item.hours)}</Text>
        </View>
        <Text style={styles.metaText} numberOfLines={2}>{item.jobs}</Text>
      </View>
    );
  }

  function renderContent() {
    if (activeTab === 'Entries') {
      if (entries.length === 0) return <Text style={styles.emptyText}>No entries yet. Tap + to add one.</Text>;
      return (
        <FlatList
          data={entries}
          keyExtractor={item => item.id}
          renderItem={renderEntryItem}
          contentContainerStyle={styles.list}
        />
      );
    }
    const data = activeTab === 'Daily' ? getDailySummary()
      : activeTab === 'Weekly' ? getWeeklySummary()
      : getMonthlySummary();
    if (data.length === 0) return <Text style={styles.emptyText}>No data yet.</Text>;
    return (
      <FlatList
        data={data}
        keyExtractor={item => item.key}
        renderItem={renderSummaryItem}
        contentContainerStyle={styles.list}
      />
    );
  }

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="light" />

      <View style={styles.header}>
        <Text style={styles.headerTitle}>Timekeeper</Text>
        {activeTab === 'Entries' && (
          <TouchableOpacity style={styles.addBtn} onPress={() => setShowForm(v => !v)}>
            <Text style={styles.addBtnText}>{showForm ? '✕' : '+'}</Text>
          </TouchableOpacity>
        )}
      </View>

      {showForm && activeTab === 'Entries' && (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.form}>
            <TextInput
              style={styles.input}
              placeholder="Job name"
              placeholderTextColor="#999"
              value={form.jobName}
              onChangeText={v => setForm(f => ({ ...f, jobName: v }))}
              returnKeyType="next"
            />
            <TextInput
              style={styles.input}
              placeholder="Date  (YYYY-MM-DD)"
              placeholderTextColor="#999"
              value={form.date}
              onChangeText={v => setForm(f => ({ ...f, date: v }))}
              keyboardType="numbers-and-punctuation"
              returnKeyType="next"
            />
            <View style={styles.timeRow}>
              <TextInput
                style={[styles.input, styles.timeInput]}
                placeholder="Start  HH:MM"
                placeholderTextColor="#999"
                value={form.startTime}
                onChangeText={v => setForm(f => ({ ...f, startTime: v }))}
                keyboardType="numbers-and-punctuation"
                returnKeyType="next"
              />
              <TextInput
                style={[styles.input, styles.timeInput]}
                placeholder="End  HH:MM"
                placeholderTextColor="#999"
                value={form.endTime}
                onChangeText={v => setForm(f => ({ ...f, endTime: v }))}
                keyboardType="numbers-and-punctuation"
                returnKeyType="done"
                onSubmitEditing={addEntry}
              />
            </View>
            <TouchableOpacity style={styles.saveBtn} onPress={addEntry}>
              <Text style={styles.saveBtnText}>Save Entry</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      )}

      <View style={styles.tabs}>
        {TABS.map(tab => (
          <TouchableOpacity
            key={tab}
            style={[styles.tab, activeTab === tab && styles.activeTab]}
            onPress={() => { setActiveTab(tab); setShowForm(false); }}
          >
            <Text style={[styles.tabText, activeTab === tab && styles.activeTabText]}>{tab}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.content}>
        {renderContent()}
      </View>
    </SafeAreaView>
  );
}

const BLUE = '#1a73e8';

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f0f4f8' },
  header: {
    backgroundColor: BLUE,
    paddingTop: Platform.OS === 'android' ? 42 : 14,
    paddingHorizontal: 16,
    paddingBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: { color: '#fff', fontSize: 22, fontWeight: '700', letterSpacing: 0.3 },
  addBtn: {
    backgroundColor: 'rgba(255,255,255,0.22)',
    width: 36, height: 36, borderRadius: 18,
    alignItems: 'center', justifyContent: 'center',
  },
  addBtnText: { color: '#fff', fontSize: 24, lineHeight: 28, fontWeight: '300' },
  form: {
    backgroundColor: '#fff',
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e7f0',
  },
  input: {
    borderWidth: 1, borderColor: '#dde3ec', borderRadius: 8,
    paddingHorizontal: 12, paddingVertical: 9,
    marginBottom: 10, fontSize: 15, color: '#222', backgroundColor: '#fafbfd',
  },
  timeRow: { flexDirection: 'row', gap: 10 },
  timeInput: { flex: 1, marginBottom: 10 },
  saveBtn: {
    backgroundColor: BLUE, borderRadius: 8,
    paddingVertical: 12, alignItems: 'center', marginTop: 2,
  },
  saveBtnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  tabs: {
    flexDirection: 'row', backgroundColor: '#fff',
    borderBottomWidth: 1, borderBottomColor: '#dde3ec',
  },
  tab: { flex: 1, paddingVertical: 12, alignItems: 'center' },
  activeTab: { borderBottomWidth: 2, borderBottomColor: BLUE },
  tabText: { fontSize: 13, color: '#888' },
  activeTabText: { color: BLUE, fontWeight: '600' },
  content: { flex: 1 },
  list: { padding: 12, paddingBottom: 24 },
  card: {
    backgroundColor: '#fff', borderRadius: 10, padding: 14, marginBottom: 10,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.07, shadowRadius: 4, elevation: 2,
  },
  cardRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  jobName: { fontSize: 16, fontWeight: '600', color: '#222', flex: 1, marginRight: 8 },
  summaryLabel: { fontSize: 15, fontWeight: '600', color: '#222', flex: 1, marginRight: 8 },
  hoursText: { fontSize: 16, fontWeight: '700', color: BLUE },
  metaText: { fontSize: 13, color: '#888', flex: 1 },
  deleteBtn: { fontSize: 15, color: '#e53935', paddingLeft: 10 },
  emptyText: { textAlign: 'center', color: '#bbb', marginTop: 70, fontSize: 16 },
});
