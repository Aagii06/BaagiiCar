import 'package:flutter/material.dart';
import 'package:mashinuud_app/api/api.dart';
import 'package:mashinuud_app/api/models.dart';
import 'package:mashinuud_app/app/constant.dart';
import 'package:mashinuud_app/app/format.dart';
import 'package:mashinuud_app/app/i18n.dart';
import 'package:mashinuud_app/app/theme.dart';
import 'package:mashinuud_app/screens/compare.dart';
import 'package:mashinuud_app/state/stores.dart';
import 'package:mashinuud_app/widgets/car.dart';
import 'package:mashinuud_app/widgets/common.dart';

const _similarCount = 12;

/// Opened from a car's page (website: the compare modal): the compare table on top, similar cars
/// below to tick in and out of it. Full screen on phones, a large dialog on tablets.
Future<void> showCompareSheet(BuildContext context, Car car) {
  final size = MediaQuery.sizeOf(context);
  if (size.width >= 720) {
    return showDialog(
      context: context,
      builder: (_) => Dialog(
        insetPadding: const EdgeInsets.all(24),
        clipBehavior: Clip.antiAlias,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.xl)),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 1100),
          child: SizedBox(
            height: size.height * 0.9,
            child: CompareSheet(car: car),
          ),
        ),
      ),
    );
  }
  return Navigator.of(context).push(MaterialPageRoute(fullscreenDialog: true, builder: (_) => CompareSheet(car: car)));
}

/// Same model first, then the same body type (or brand when the body type is unknown).
Future<List<Car>> _similarTo(Car car) async {
  final results = await Future.wait([
    if (car.carModelId != null) Api.searchCars(CarSearch(modelId: car.carModelId, pageSize: _similarCount + 1)),
    Api.searchCars(
      CarSearch(
        bodyTypeIds: car.bodyTypeId != null ? [car.bodyTypeId!] : const [],
        brandIds: car.bodyTypeId == null ? [car.brandId] : const [],
        pageSize: _similarCount + 1,
      ),
    ),
  ]);
  final seen = {car.id};
  return [
    for (final page in results)
      for (final c in page.rows)
        if (seen.add(c.id)) c,
  ].take(_similarCount).toList();
}

class CompareSheet extends StatefulWidget {
  final Car car;
  const CompareSheet({super.key, required this.car});
  @override
  State<CompareSheet> createState() => _CompareSheetState();
}

class _CompareSheetState extends State<CompareSheet> {
  /// Cars on hand (this one, the similar ones, fetched ones) so a tick shows at once.
  final Map<int, Car> _cars = {};
  late final Future<List<Car>> _similar;
  bool _loading = false;
  Object? _error;
  bool _diffOnly = false;

  @override
  void initState() {
    super.initState();
    _cars[widget.car.id] = widget.car;
    _similar = _similarTo(widget.car).then((list) {
      for (final c in list) {
        _cars.putIfAbsent(c.id, () => c);
      }
      if (mounted) setState(() {});
      return list;
    });
    Stores.compare.addListener(_sync);
    _sync();
  }

  @override
  void dispose() {
    Stores.compare.removeListener(_sync);
    super.dispose();
  }

  /// Fetch picked cars added elsewhere (or through the search picker).
  Future<void> _sync() async {
    final missing = Stores.compare.ids.where((id) => !_cars.containsKey(id)).toList();
    setState(() {});
    if (missing.isEmpty) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      for (final c in await Api.getCarsByIds(missing)) {
        _cars[c.id] = c;
      }
    } catch (e) {
      _error = e;
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  /// Leave the sheet for another car's page; this car's page is right under it.
  void _openCar(Car c) {
    final nav = Navigator.of(context);
    nav.pop();
    if (c.id != widget.car.id) openCar(nav.context, c);
  }

  void _openCompareTab() {
    Navigator.of(context).popUntil((r) => r.isFirst);
    Stores.shell.go(ShellController.compare);
  }

  @override
  Widget build(BuildContext context) {
    final store = Stores.compare;
    final ids = store.ids;
    final cars = [for (final id in ids) ?_cars[id]];
    final inList = store.has(widget.car.id);

    return Scaffold(
      backgroundColor: AppPalette.background,
      appBar: AppBar(
        automaticallyImplyLeading: false,
        titleSpacing: 16,
        title: Row(
          children: [
            Text(tr('Харьцуулалт')),
            const SizedBox(width: 10),
            Text(
              '${ids.length} / ${AppConstants.compareMax}',
              style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppPalette.mutedForeground),
            ),
          ],
        ),
        actions: [
          IconButton(tooltip: tr('Хаах'), onPressed: () => Navigator.pop(context), icon: const Icon(Icons.close_rounded)),
          const SizedBox(width: 4),
        ],
      ),
      body: ListView(
        padding: EdgeInsets.fromLTRB(16, 12, 16, 24 + MediaQuery.paddingOf(context).bottom),
        children: [
          if (!inList)
            Container(
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.fromLTRB(14, 10, 10, 10),
              decoration: BoxDecoration(color: AppPalette.amberSoft, borderRadius: BorderRadius.circular(AppRadius.md)),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      store.full
                          ? tr('Хамгийн ихдээ {n} машин харьцуулна. Энэ машиныг нэмэхийн тулд нэгийг хасна уу.', {'n': AppConstants.compareMax})
                          : tr('Энэ машин харьцуулалтад ороогүй байна.'),
                      style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: AppPalette.amberInk),
                    ),
                  ),
                  const SizedBox(width: 8),
                  FilledButton.icon(
                    onPressed: store.full ? null : () => store.toggle(widget.car.id),
                    icon: const Icon(Icons.add_rounded, size: 18),
                    label: Text(tr('Нэмэх')),
                    style: FilledButton.styleFrom(
                      backgroundColor: AppPalette.dark,
                      minimumSize: const Size(0, 38),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.md)),
                    ),
                  ),
                ],
              ),
            ),
          if (cars.length > 1) ...[DiffOnlyToggle(value: _diffOnly, onChanged: (v) => setState(() => _diffOnly = v)), const SizedBox(height: 12)],
          if (_error != null) ErrorView(message: '$_error', onRetry: _sync),
          if (_loading && cars.length < ids.length) const PageSkeleton(count: 1, padding: EdgeInsets.only(bottom: 12)),
          CompareTable(
            cars: cars,
            diffOnly: _diffOnly,
            currentId: widget.car.id,
            onOpenCar: _openCar,
            onAdd: store.full ? null : () => showComparePicker(context),
          ),
          if (cars.length == 1)
            Padding(
              padding: const EdgeInsets.only(top: 10),
              child: Text(tr('Доорх төстэй машинуудаас сонгоод харьцуулна уу.'), style: const TextStyle(fontSize: 13, color: AppPalette.mutedForeground)),
            ),
          const SizedBox(height: 28),
          Row(
            children: [
              Expanded(
                child: Text(tr('Төстэй машинууд'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
              ),
              TextButton.icon(
                onPressed: store.full ? null : () => showComparePicker(context),
                icon: const Icon(Icons.search_rounded, size: 18),
                label: Text(tr('Бусад машин хайх')),
                style: TextButton.styleFrom(
                  foregroundColor: AppPalette.primary,
                  textStyle: const TextStyle(fontWeight: FontWeight.w700),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          FutureBuilder<List<Car>>(
            future: _similar,
            builder: (context, snap) {
              if (snap.connectionState != ConnectionState.done) {
                return const RowsSkeleton(count: 3, thumbWidth: 80, thumbHeight: 56, rowPadding: EdgeInsets.only(bottom: 12));
              }
              final list = snap.data ?? const <Car>[];
              if (list.isEmpty) {
                return Text(tr('Тохирох зар олдсонгүй'), style: const TextStyle(color: AppPalette.mutedForeground));
              }
              return LayoutBuilder(
                builder: (context, box) {
                  const gap = 10.0;
                  final n = (box.maxWidth / 200).floor().clamp(2, 5);
                  final w = (box.maxWidth - gap * (n - 1)) / n;
                  return Wrap(
                    spacing: gap,
                    runSpacing: gap,
                    children: [
                      for (final c in list)
                        SizedBox(
                          width: w,
                          child: _SimilarTile(car: c),
                        ),
                    ],
                  );
                },
              );
            },
          ),
          if (cars.length > 1) ...[
            const SizedBox(height: 24),
            PrimaryButton(label: tr('Бүтэн хуудсаар харах'), icon: Icons.arrow_forward_rounded, onTap: _openCompareTab),
          ],
        ],
      ),
    );
  }
}

/// A similar car to tick into the comparison (or out again).
class _SimilarTile extends StatelessWidget {
  final Car car;
  const _SimilarTile({required this.car});

  @override
  Widget build(BuildContext context) {
    final store = Stores.compare;
    final on = store.has(car.id);
    final blocked = store.full && !on;
    return Opacity(
      opacity: blocked ? 0.5 : 1,
      child: Material(
        color: Colors.white,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.md),
          side: BorderSide(color: on ? AppPalette.primary : AppPalette.border, width: 2),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: blocked ? null : () => store.toggle(car.id),
          child: Padding(
            padding: const EdgeInsets.all(6),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Stack(
                  children: [
                    AspectRatio(
                      aspectRatio: 4 / 3,
                      child: CarImage(car, size: 'thumb', radius: AppRadius.sm),
                    ),
                    Positioned(
                      right: 6,
                      top: 6,
                      child: Container(
                        width: 30,
                        height: 30,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: on ? AppPalette.primary : Colors.white,
                          boxShadow: const [BoxShadow(color: Color(0x22000000), blurRadius: 3)],
                        ),
                        child: Icon(on ? Icons.check_rounded : Icons.add_rounded, size: 18, color: on ? Colors.white : AppPalette.primary),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 2),
                  child: Text.rich(
                    TextSpan(
                      children: [
                        TextSpan(text: car.title),
                        if (car.manufacturedYear != null)
                          TextSpan(
                            text: ' · ${car.manufacturedYear}',
                            style: const TextStyle(fontWeight: FontWeight.w400, color: AppPalette.mutedForeground),
                          ),
                      ],
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                  ),
                ),
                const SizedBox(height: 2),
                Padding(
                  padding: const EdgeInsets.fromLTRB(2, 0, 2, 2),
                  child: Text.rich(
                    TextSpan(
                      style: const TextStyle(fontSize: 12, color: AppPalette.mutedForeground),
                      children: [
                        TextSpan(
                          text: formatPriceShort(car.price),
                          style: const TextStyle(fontWeight: FontWeight.w700, color: AppPalette.primary),
                        ),
                        if (car.mileage != null) TextSpan(text: ' · ${formatKm(car.mileage)}'),
                      ],
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
