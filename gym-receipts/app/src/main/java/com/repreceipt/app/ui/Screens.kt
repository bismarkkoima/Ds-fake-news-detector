package com.repreceipt.app.ui

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.repreceipt.app.*
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.YearMonth

private val PaperSide = listOf(Color(0xFF128577), Color(0xFF0A544B), Color(0xFF107A6D))

/** Room for the floating bar at the bottom of the tab screens. */
private val BAR_SPACE = 120.dp

@Composable
private fun page(bottom: androidx.compose.ui.unit.Dp = 24.dp): PaddingValues {
    val safe = WindowInsets.safeDrawing.asPaddingValues()
    return PaddingValues(20.dp, safe.calculateTopPadding() + 12.dp, 20.dp, safe.calculateBottomPadding() + bottom)
}

@Composable
fun HomeScreen(books: Books, today: LocalDate, onPayment: (Long) -> Unit, onClient: (Long) -> Unit, onRemind: (ClientRow) -> Unit) {
    var back by rememberSaveable { mutableIntStateOf(0) }
    val month = YearMonth.from(today).minusMonths(back.toLong())
    val inMonth = remember(books.payments, month) { books.payments.filter { YearMonth.from(it.paid) == month } }
    val total = inMonth.groupBy { it.currency }.map { (c, l) -> money(c, l.sumOf { it.amount }) }
        .ifEmpty { listOf(money(books.business.currency, 0)) }.joinToString(" + ")
    val due = remember(books.clients, today) {
        books.clients.filter { standing(it.paidUntil, today).let { s -> s == Standing.LAPSED || s == Standing.SOON } }.sortedBy { it.paidUntil }
    }

    LazyColumn(Modifier.fillMaxSize(), contentPadding = page(BAR_SPACE), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item {
            Text(
                books.business.gym, Modifier.padding(top = 20.dp, bottom = 28.dp).fillMaxWidth(.85f),
                style = MaterialTheme.typography.displayMedium, color = Chalk, maxLines = 2, overflow = TextOverflow.Ellipsis,
            )
        }
        item {
            // Six months: the latest ones, or six ending at the month being viewed.
            val last = if (back < 6) YearMonth.from(today) else month
            val totals = remember(books.payments, last, books.business.currency) {
                (5L downTo 0L).map { last.minusMonths(it) }.map { m ->
                    m to books.payments.filter { it.currency == books.business.currency && YearMonth.from(it.paid) == m }.sumOf { it.amount }
                }
            }
            IncomeTowers(
                totals, month, { money(books.business.currency, it) },
                { back = java.time.temporal.ChronoUnit.MONTHS.between(it, YearMonth.from(today)).toInt() }, Modifier.padding(bottom = 6.dp),
            )
        }
        item {
            Panel(Modifier.padding(bottom = 26.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Collected in ${month.pretty()}", Modifier.weight(1f), style = MaterialTheme.typography.titleSmall, color = Chalk)
                    IconButton({ back++ }) { Icon(Icons.Previous, "Previous month") }
                    IconButton({ back-- }, enabled = back > 0) { Icon(Icons.Next, "Next month") }
                }
                Text(
                    total, style = if (total.length > 11) MaterialTheme.typography.displaySmall else MaterialTheme.typography.displayLarge,
                    color = Chalk, maxLines = 2,
                )
                Spacer(Modifier.height(6.dp))
                val payments = if (inMonth.size == 1) "1 payment" else "${inMonth.size} payments"
                val active = books.clients.count { it.paidUntil != null && !it.paidUntil.isBefore(today) }
                Text("$payments. Clients paid up today: $active of ${books.clients.size}.", style = MaterialTheme.typography.bodyMedium, color = Dust)
            }
        }
        if (due.isNotEmpty() && back == 0) {
            item { Heading("Renewals due", Modifier.padding(bottom = 4.dp)) }
            items(due, key = { "c${it.client.id}" }) { row ->
                ClientLine(row, today, onRemind = { onRemind(row) }) { onClient(row.client.id) }
            }
            item { Spacer(Modifier.height(12.dp)) }
        }
        item { Heading("Payments", Modifier.padding(bottom = 4.dp)) }
        if (inMonth.isEmpty()) item {
            Text("No payments in ${month.pretty()}. Tap + to record one and send the receipt.", style = MaterialTheme.typography.bodyMedium, color = Dust)
        }
        items(inMonth, key = { "p${it.id}" }) { p -> PaymentRow(p) { onPayment(p.id) } }
    }
}

@Composable
fun ClientsScreen(books: Books, today: LocalDate, onClient: (Long) -> Unit, onSave: (Client) -> Unit) {
    var search by rememberSaveable { mutableStateOf("") }
    var adding by rememberSaveable { mutableStateOf(false) }
    val shown = books.clients.filter {
        it.client.name.contains(search.trim(), true) || (search.isNotBlank() && it.client.phone.contains(search.trim()))
    }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = page(BAR_SPACE), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item {
            Row(Modifier.padding(top = 20.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("Clients", Modifier.weight(1f), style = MaterialTheme.typography.displayMedium, color = Chalk)
                GlassIcon(Icons.Add, "Add client") { adding = true }
            }
        }
        if (books.clients.isNotEmpty()) item { Field("Search by name or phone", search, { search = it }) }
        if (shown.isEmpty()) item {
            Text(
                if (books.clients.isEmpty()) "No clients yet. Add one here, or tap + to record a payment and the client is added for you."
                else "No client matches \"$search\".",
                Modifier.padding(top = 8.dp), style = MaterialTheme.typography.bodyMedium, color = Dust,
            )
        }
        items(shown, key = { it.client.id }) { row -> ClientLine(row, today) { onClient(row.client.id) } }
    }
    if (adding) ClientDialog(Client(name = ""), { adding = false }, onSave)
}

@Composable
fun ClientDialog(client: Client, onDismiss: () -> Unit, onSave: (Client) -> Unit) {
    var name by rememberSaveable { mutableStateOf(client.name) }
    var phone by rememberSaveable { mutableStateOf(client.phone) }
    AlertDialog(
        onDismissRequest = onDismiss, title = { Text(if (client.id == 0L) "Add client" else "Edit client") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Field("Name", name, { name = it }, words = true)
                Field("WhatsApp number", phone, { phone = it }, keyboard = KeyboardType.Phone, limit = 24)
            }
        },
        confirmButton = {
            TextButton({ onSave(client.copy(name = name.trim(), phone = phone.trim())); onDismiss() }, enabled = name.isNotBlank()) { Text("Save") }
        },
        dismissButton = { TextButton(onDismiss) { Text("Cancel") } },
    )
}

@Composable
fun ClientScreen(
    row: ClientRow, payments: List<Payment>, today: LocalDate, onBack: () -> Unit, onPayment: (Long) -> Unit,
    onNew: () -> Unit, onRemind: () -> Unit, onSave: (Client) -> Unit, onDelete: () -> Unit,
) {
    var editing by rememberSaveable { mutableStateOf(false) }
    var deleting by rememberSaveable { mutableStateOf(false) }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = page(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item {
            TopBar("Client", onBack) {
                GlassIcon(Icons.Edit, "Edit client") { editing = true }
                GlassIcon(Icons.Delete, "Delete client") { deleting = true }
            }
        }
        item {
            Panel(Modifier.padding(top = 80.dp, bottom = 12.dp)) {
                Text(row.client.name, style = MaterialTheme.typography.displaySmall, color = Chalk, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(row.client.phone.ifBlank { "No phone number" }, style = MaterialTheme.typography.bodyLarge, color = Dust)
                Spacer(Modifier.height(16.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    PlateMark(standing(row.paidUntil, today))
                    Text(standingText(row.paidUntil, today), style = MaterialTheme.typography.titleMedium, color = Chalk)
                }
            }
        }
        item {
            Row(Modifier.padding(top = 8.dp, bottom = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                MainButton("Record payment", Icons.Add, Modifier.weight(1f), onClick = onNew)
                GlassIcon(Icons.Chat, "Send WhatsApp reminder", onClick = onRemind)
            }
        }
        item { Heading("Payments", Modifier.padding(vertical = 4.dp)) }
        if (payments.isEmpty()) item { Text("Nothing recorded for this client yet.", style = MaterialTheme.typography.bodyMedium, color = Dust) }
        items(payments, key = { it.id }) { p -> PaymentRow(p) { onPayment(p.id) } }
    }
    if (editing) ClientDialog(row.client, { editing = false }, onSave)
    if (deleting) Confirm(
        "Delete ${row.client.name}?", "They leave your client list. Their past receipts stay in your payments and totals.",
        "Delete client", { deleting = false }, onDelete,
    )
}

private val METHODS = listOf("Cash", "Mobile money", "Bank transfer", "Card")

@OptIn(ExperimentalLayoutApi::class, ExperimentalMaterial3Api::class)
@Composable
fun PaymentForm(
    books: Books, now: LocalDateTime, existing: Payment?, forClient: ClientRow?, onBack: () -> Unit, onSave: (Payment) -> Unit,
) {
    val today = now.toLocalDate()
    var clientId by rememberSaveable { mutableStateOf(existing?.clientId ?: forClient?.client?.id) }
    var name by rememberSaveable { mutableStateOf(existing?.clientName ?: forClient?.client?.name.orEmpty()) }
    var phone by rememberSaveable { mutableStateOf(existing?.phone ?: forClient?.client?.phone.orEmpty()) }
    var amount by rememberSaveable { mutableStateOf((existing ?: forClient?.lastPayment)?.let { formatAmount(it.amount) }.orEmpty()) }
    var plan by rememberSaveable { mutableStateOf(existing?.plan ?: forClient?.lastPayment?.plan?.takeIf { it != Plan.CUSTOM.name } ?: Plan.MONTH.name) }
    var start by rememberSaveable { mutableStateOf(existing?.periodStart ?: nextStart(forClient?.paidUntil, today).toString()) }
    var customEnd by rememberSaveable { mutableStateOf(existing?.periodEnd ?: start) }
    var date by rememberSaveable { mutableStateOf((existing?.paid ?: now).toLocalDate().toString()) }
    var time by rememberSaveable { mutableStateOf((existing?.paid ?: now).toLocalTime().withSecond(0).withNano(0).toString()) }
    var method by rememberSaveable { mutableStateOf(existing?.method ?: forClient?.lastPayment?.method ?: METHODS[0]) }
    var note by rememberSaveable { mutableStateOf(existing?.note.orEmpty()) }
    var tried by rememberSaveable { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    var picking by rememberSaveable { mutableStateOf("") }

    val currency = existing?.currency ?: books.business.currency
    val startDate = LocalDate.parse(start)
    val chosen = Plan.valueOf(plan)
    val endDate = if (chosen == Plan.CUSTOM) LocalDate.parse(customEnd) else chosen.endFrom(startDate)
    val value = parseAmount(amount)
    val valid = name.isNotBlank() && value != null && !endDate.isBefore(startDate)

    fun pick(row: ClientRow) {
        clientId = row.client.id; name = row.client.name; phone = row.client.phone
        start = nextStart(row.paidUntil, today).toString(); customEnd = start
        row.lastPayment?.let { last ->
            amount = formatAmount(last.amount); method = last.method
            if (last.plan != Plan.CUSTOM.name) plan = last.plan
        }
    }

    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(page()),
        verticalArrangement = Arrangement.spacedBy(24.dp),
    ) {
        TopBar(if (existing == null) "New payment" else "Edit payment", onBack)
        Panel {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Field(
                    "Client name", name, { typed -> name = typed; if (existing == null) clientId = null }, words = true,
                    error = if (tried && name.isBlank()) "Enter the client's name" else null,
                )
                val matches = if (existing != null || clientId != null) emptyList()
                else books.clients.filter { it.client.name.contains(name.trim(), true) }.take(6)
                if (matches.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    matches.forEach { row -> SuggestionChip({ pick(row) }, { Text(row.client.name, color = Chalk) }) }
                }
                Field("WhatsApp number", phone, { phone = it }, keyboard = KeyboardType.Phone, limit = 24, hint = "Optional. Opens their chat when you send the receipt.")
            }
        }
        Panel {
            Field(
                "Amount ($currency)", amount, { amount = it }, keyboard = KeyboardType.Decimal, limit = 14,
                error = if (tried && value == null) "Enter an amount, such as 2500 or 49.50" else null,
            )
            Spacer(Modifier.height(12.dp))
            Text("Paid by", style = MaterialTheme.typography.titleSmall, color = Chalk)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                METHODS.forEach { Choice(it, method == it) { method = it } }
            }
            Spacer(Modifier.height(12.dp))
            Text("Paid on", style = MaterialTheme.typography.titleSmall, color = Chalk)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PickButton(LocalDate.parse(date).pretty(), "Payment date") { picking = "date" }
                PickButton(LocalTime.parse(time).format(java.time.format.DateTimeFormatter.ofPattern("h:mm a", java.util.Locale.ENGLISH)), "Payment time") { picking = "time" }
            }
        }
        Panel {
            Text("Paid for", style = MaterialTheme.typography.titleSmall, color = Chalk)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Plan.entries.forEach { p -> Choice(p.label, chosen == p) { if (p == Plan.CUSTOM) customEnd = endDate.toString(); plan = p.name } }
            }
            Spacer(Modifier.height(8.dp))
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PickButton(startDate.pretty(), "First day") { picking = "start" }
                Text("to", color = Dust)
                if (chosen == Plan.CUSTOM) PickButton(endDate.pretty(), "Last day") { picking = "end" }
                else Text(endDate.pretty(), style = MaterialTheme.typography.labelLarge, color = Chalk)
            }
            if (endDate.isBefore(startDate)) Text("The last day must be after the first day.", color = MaterialTheme.colorScheme.error)
        }
        Panel { Field("Note (optional)", note, { note = it }, limit = 140, single = false) }
        MainButton(if (existing == null) "Save and view receipt" else "Save changes", modifier = Modifier.fillMaxWidth()) {
            tried = true
            if (valid && !saving) {
                saving = true
                // Typing a known client's name in full counts as picking them.
                val known = if (existing != null) null else books.clients.firstOrNull {
                    it.client.name.equals(name.trim(), true) && (phone.isBlank() || it.client.phone.isBlank() || it.client.phone == phone.trim())
                }
                onSave(
                    Payment(
                        id = existing?.id ?: 0, clientId = clientId ?: known?.client?.id, clientName = name.trim(), phone = phone.trim(),
                        amount = value, currency = currency, paidAt = LocalDate.parse(date).atTime(LocalTime.parse(time)).toString(),
                        periodStart = startDate.toString(), periodEnd = endDate.toString(), plan = plan, method = method, note = note.trim(),
                    ),
                )
            }
        }
        if (tried && !valid) Text("Fix the fields marked above, then save.", color = MaterialTheme.colorScheme.error)
    }

    when (picking) {
        "date" -> DatePick(date, { picking = "" }) { date = it }
        "start" -> DatePick(start, { picking = "" }) { start = it }
        "end" -> DatePick(customEnd, { picking = "" }) { customEnd = it }
        "time" -> {
            val t = LocalTime.parse(time)
            val state = rememberTimePickerState(t.hour, t.minute, false)
            AlertDialog(
                onDismissRequest = { picking = "" }, text = { TimePicker(state) },
                confirmButton = { TextButton({ time = LocalTime.of(state.hour, state.minute).toString(); picking = "" }) { Text("Set time") } },
                dismissButton = { TextButton({ picking = "" }) { Text("Cancel") } },
            )
        }
    }
}

@Composable
private fun Choice(text: String, selected: Boolean, onClick: () -> Unit) =
    FilterChip(selected, onClick, { Text(text, style = MaterialTheme.typography.labelLarge) }, colors = FilterChipDefaults.filterChipColors(labelColor = Chalk))

@Composable
private fun PickButton(text: String, label: String, onClick: () -> Unit) =
    OutlinedButton(onClick, Modifier.semantics { contentDescription = "$label, $text" }, contentPadding = PaddingValues(horizontal = 16.dp)) {
        Text(text, color = Chalk)
    }

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DatePick(value: String, onDismiss: () -> Unit, onPick: (String) -> Unit) {
    val dayMs = 86_400_000L
    val state = rememberDatePickerState(LocalDate.parse(value).toEpochDay() * dayMs)
    DatePickerDialog(
        onDismiss,
        confirmButton = {
            TextButton({ state.selectedDateMillis?.let { onPick(LocalDate.ofEpochDay(Math.floorDiv(it, dayMs)).toString()) }; onDismiss() }) { Text("Set date") }
        },
        dismissButton = { TextButton(onDismiss) { Text("Cancel") } },
    ) { DatePicker(state) }
}

@Composable
fun ReceiptScreen(payment: Payment, business: Business, sharing: Sharing, onBack: () -> Unit, onEdit: () -> Unit, onDelete: () -> Unit) {
    val context = LocalContext.current
    val painter = remember { ReceiptPainter(context) }
    var deleting by rememberSaveable { mutableStateOf(false) }
    var choosing by remember { mutableStateOf(false) }
    val save = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/pdf")) { uri ->
        if (uri != null) sharing.saveTo(uri, payment, business)
    }
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(page()),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(24.dp),
    ) {
        TopBar("Receipt", onBack) {
            GlassIcon(Icons.Edit, "Edit payment", onClick = onEdit)
            GlassIcon(Icons.Delete, "Delete payment") { deleting = true }
        }
        val paper = RoundedCornerShape(10.dp)
        Canvas(
            Modifier.widthIn(max = 460.dp).fillMaxWidth(.9f).tilted(11f).slab(7.dp, 10.dp, PaperSide).aspectRatio(ReceiptPainter.W / ReceiptPainter.H)
                .clip(paper).semantics {
                    contentDescription = "Receipt ${payment.number} for ${payment.clientName}, " +
                        "${money(payment.currency, payment.amount)}, ${periodLabel(payment.start, payment.end)}"
                },
        ) {
            drawIntoCanvas {
                val c = it.nativeCanvas
                val scale = size.width / ReceiptPainter.W
                c.save(); c.scale(scale, scale); painter.draw(c, payment, business); c.restore()
            }
        }
        MainButton("Send on WhatsApp", Icons.Chat, Modifier.fillMaxWidth()) {
            val apps = sharing.whatsAppApps()
            if (apps.size > 1) choosing = true else sharing.whatsApp(payment, business, apps.firstOrNull())
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            GlassAction(Icons.Save, "Save PDF", Modifier.weight(1f)) {
                // Some phones ship without a file picker; sharing still lets them keep the PDF.
                try { save.launch(sharing.fileName(payment)) } catch (_: android.content.ActivityNotFoundException) { sharing.sharePdf(payment, business) }
            }
            GlassAction(Icons.Print, "Print", Modifier.weight(1f)) { sharing.print(payment, business) }
            GlassAction(Icons.Picture, "Picture", Modifier.weight(1f)) { sharing.sharePicture(payment, business) }
        }
    }
    if (choosing) AlertDialog(
        onDismissRequest = { choosing = false }, title = { Text("Send with") },
        text = { Text("Both WhatsApp apps are on this phone.") },
        confirmButton = { TextButton({ choosing = false; sharing.whatsApp(payment, business, "com.whatsapp.w4b") }) { Text("WhatsApp Business") } },
        dismissButton = { TextButton({ choosing = false; sharing.whatsApp(payment, business, "com.whatsapp") }) { Text("WhatsApp") } },
    )
    if (deleting) Confirm(
        "Delete receipt ${payment.number}?", "The payment is removed from your totals. This can't be undone.",
        "Delete payment", { deleting = false }, onDelete,
    )
}

/** Used for first-time setup and for the "My gym" tab. */
@Composable
fun BusinessScreen(business: Business, setup: Boolean, onSave: (Business) -> Unit) {
    var gym by rememberSaveable { mutableStateOf(business.gym) }
    var instructor by rememberSaveable { mutableStateOf(business.instructor) }
    var phone by rememberSaveable { mutableStateOf(business.phone) }
    var currency by rememberSaveable { mutableStateOf(business.currency) }
    var code by rememberSaveable { mutableStateOf(business.countryCode) }
    var footer by rememberSaveable { mutableStateOf(business.footer) }
    var tried by rememberSaveable { mutableStateOf(false) }
    val draft = Business(gym.trim(), instructor.trim(), phone.trim(), currency.trim(), code.trim().removePrefix("+"), footer.trim())

    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(page(if (setup) 24.dp else BAR_SPACE)),
        verticalArrangement = Arrangement.spacedBy(24.dp),
    ) {
        Text(
            if (setup) "Set up your receipts" else "My gym", Modifier.padding(top = 20.dp),
            style = MaterialTheme.typography.displayMedium, color = Chalk,
        )
        Text("These details appear on every receipt you send.", style = MaterialTheme.typography.bodyLarge, color = Chalk)
        Panel {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Field("Gym or business name", gym, { gym = it }, words = true, limit = 40, error = if (tried && gym.isBlank()) "Enter a name for your receipts" else null)
                Field("Your name", instructor, { instructor = it }, words = true, limit = 40)
                Field("Your phone", phone, { phone = it }, keyboard = KeyboardType.Phone, limit = 24)
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Field("Currency", currency, { currency = it }, Modifier.weight(1f), limit = 5, hint = "Such as USD or KSh", error = if (tried && currency.isBlank()) "Enter a currency" else null)
                    Field("Country code", code, { code = it }, Modifier.weight(1f), keyboard = KeyboardType.Phone, limit = 5, hint = "Such as 254 or 44")
                }
                Field("Message on receipts", footer, { footer = it }, limit = 100, single = false)
            }
        }
        val saved = !setup && draft == business
        MainButton(if (setup) "Start" else if (saved) "Saved" else "Save details", modifier = Modifier.fillMaxWidth(), enabled = !saved) {
            tried = true
            if (draft.ready) onSave(draft)
        }
    }
}
