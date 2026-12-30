package com.repreceipt.app

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.time.LocalDate

data class ClientRow(val client: Client, val paidUntil: LocalDate?, val lastPayment: Payment?)

data class Books(
    val loaded: Boolean = false,
    val business: Business = Business(),
    val clients: List<ClientRow> = emptyList(),
    val payments: List<Payment> = emptyList(),
)

class AppModel(app: Application) : AndroidViewModel(app) {
    private val store = AppDatabase.get(app).store()
    private val prefs = BusinessPrefs(app)
    private val business = MutableStateFlow(prefs.load())

    val books = combine(store.clients(), store.payments(), business) { clients, payments, b ->
        val byClient = payments.groupBy { it.clientId }
        Books(
            loaded = true,
            business = b,
            clients = clients.map { c ->
                val own = byClient[c.id].orEmpty()
                ClientRow(c, own.maxOfOrNull { it.end }, own.firstOrNull())
            },
            payments = payments,
        )
    }.stateIn(viewModelScope, SharingStarted.Eagerly, Books(business = business.value))

    fun saveBusiness(b: Business) {
        prefs.save(b)
        business.value = b
    }

    fun savePayment(p: Payment, done: (Long) -> Unit) = viewModelScope.launch { done(store.save(p)) }
    fun deletePayment(id: Long) = viewModelScope.launch { store.deletePayment(id) }
    fun saveClient(c: Client) = viewModelScope.launch { if (c.id == 0L) store.add(c) else store.update(c) }
    fun deleteClient(id: Long) = viewModelScope.launch { store.deleteClient(id) }
}
