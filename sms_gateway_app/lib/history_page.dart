import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Илгээсэн SMS-ийн түүх (утсан дээр хадгалагдсан, native SmsHistory.kt)
class HistoryPage extends StatefulWidget {
  const HistoryPage({super.key, required this.channel});

  final MethodChannel channel;

  @override
  State<HistoryPage> createState() => _HistoryPageState();
}

class _HistoryPageState extends State<HistoryPage> {
  List<Map> _items = [];
  bool _loading = true;
  String _query = '';
  String _filter = 'all'; // all | delivered | pending | failed

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final items = await widget.channel.invokeListMethod<Map>('history') ?? [];
    if (mounted) setState(() => (_items = items, _loading = false));
  }

  Future<void> _clear() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Түүх цэвэрлэх үү?'),
        content: const Text('Илгээсэн SMS-ийн бүх түүх энэ утаснаас устна.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Болих')),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Устгах')),
        ],
      ),
    );
    if (ok != true) return;
    await widget.channel.invokeMethod('clearHistory');
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final query = _query.trim().toLowerCase();
    final visible = _items.where((item) {
      if (_filter != 'all' && _state(item) != _filter) return false;
      if (query.isEmpty) return true;
      return '${item['phonenumber']} ${item['text']} ${item['server']}'.toLowerCase().contains(query);
    }).toList();
    int count(String state) => _items.where((i) => _state(i) == state).length;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Илгээсэн SMS'),
        actions: [
          IconButton(onPressed: _load, icon: const Icon(Icons.refresh), tooltip: 'Шинэчлэх'),
          IconButton(
            onPressed: _items.isEmpty ? null : _clear,
            icon: const Icon(Icons.delete_sweep_outlined),
            tooltip: 'Цэвэрлэх',
          ),
        ],
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
            child: TextField(
              onChanged: (value) => setState(() => _query = value),
              decoration: const InputDecoration(
                hintText: 'Дугаар, текстээр хайх',
                prefixIcon: Icon(Icons.search),
                border: OutlineInputBorder(),
                isDense: true,
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            child: SegmentedButton<String>(
              showSelectedIcon: false,
              segments: [
                ButtonSegment(value: 'all', label: Text('Бүгд ${_items.length}')),
                ButtonSegment(value: 'delivered', label: Text('Хүрсэн ${count('delivered')}')),
                ButtonSegment(value: 'pending', label: Text('Хүлээж ${count('pending')}')),
                ButtonSegment(value: 'failed', label: Text('Алдаа ${count('failed')}')),
              ],
              selected: {_filter},
              onSelectionChanged: (s) => setState(() => _filter = s.first),
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : visible.isEmpty
                    ? const Center(child: Text('SMS алга'))
                    : RefreshIndicator(
                        onRefresh: _load,
                        child: ListView.separated(
                          itemCount: visible.length,
                          separatorBuilder: (_, _) => const Divider(height: 1),
                          itemBuilder: (context, i) => _HistoryTile(item: visible[i]),
                        ),
                      ),
          ),
        ],
      ),
    );
  }
}

/// delivered: хүлээн авагчид хүрсэн · pending: сүлжээнд гарсан, хүргэлтийн тайлан ирээгүй
/// (хуучин бичлэг ч энд) · failed: илгээж чадаагүй эсвэл оператор хүргэж чадаагүй
String _state(Map item) {
  if (item['status'] != 'sent') return 'failed';
  return switch (item['delivery']) {
    'delivered' => 'delivered',
    'failed' => 'failed',
    _ => 'pending',
  };
}

class _HistoryTile extends StatelessWidget {
  const _HistoryTile({required this.item});

  final Map item;

  static String _two(int n) => n.toString().padLeft(2, '0');

  static String _formatTime(int millis) {
    final t = DateTime.fromMillisecondsSinceEpoch(millis);
    return '${t.year}-${_two(t.month)}-${_two(t.day)} ${_two(t.hour)}:${_two(t.minute)}:${_two(t.second)}';
  }

  @override
  Widget build(BuildContext context) {
    final sendError = (item['error'] as String?) ?? '';
    final delivery = (item['delivery'] as String?) ?? '';
    final deliveryError = (item['deliveryError'] as String?) ?? '';
    final (icon, color, note) = switch ((item['status'], delivery)) {
      (!= 'sent', _) => (Icons.error, Colors.red, sendError),
      (_, 'delivered') => (Icons.done_all, Colors.green, 'Хүлээн авагчид хүрсэн'),
      (_, 'failed') => (Icons.cancel, Colors.red, 'Хүрсэнгүй: $deliveryError'),
      (_, 'retrying') => (Icons.schedule, Colors.orange, 'Оператор дахин оролдож байна: $deliveryError'),
      (_, 'pending') => (Icons.check, Colors.orange, 'Сүлжээнд гарсан, хүргэлтийн тайлан ирээгүй'),
      _ => (Icons.check, Colors.grey, 'Сүлжээнд гарсан (хүргэлт шалгаагүй)'),
    };
    final muted = Theme.of(context).textTheme.bodySmall;
    return ListTile(
      leading: Icon(icon, color: color),
      title: Text('${item['phonenumber']}'),
      subtitle: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const SizedBox(height: 2),
          Text('${item['text']}'),
          if (note.isNotEmpty) Text(note, style: TextStyle(color: color)),
          const SizedBox(height: 2),
          Text('${_formatTime(item['time'] as int)} · ${item['server']}', style: muted),
        ],
      ),
      isThreeLine: true,
      onLongPress: () {
        Clipboard.setData(ClipboardData(text: '${item['phonenumber']}'));
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Дугаар хууллаа')));
      },
    );
  }
}
