package com.repreceipt.app

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.Insert
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Transaction
import androidx.room.Update
import kotlinx.coroutines.flow.Flow
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import java.util.Currency
import java.util.Locale

@Entity(tableName = "clients")
data class Client(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val name: String,
    val phone: String = "",
)

/**
 * [clientName], [phone] and [currency] are copied onto the payment so an issued receipt
 * stays the same after the client is removed or the settings change.
 */
@Entity(
    tableName = "payments",
    foreignKeys = [ForeignKey(
        entity = Client::class, parentColumns = ["id"], childColumns = ["clientId"],
        onDelete = ForeignKey.SET_NULL,
    )],
    indices = [Index("clientId")],
)
data class Payment(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val clientId: Long?,
    val clientName: String,
    val phone: String,
    val amount: Long,
    val currency: String,
    val paidAt: String,
    val periodStart: String,
    val periodEnd: String,
    val plan: String,
    val method: String,
    val note: String = "",
) {
    val number get() = "IL-%04d".format(Locale.ENGLISH, id)
    val paid: LocalDateTime get() = LocalDateTime.parse(paidAt)
    val start: LocalDate get() = LocalDate.parse(periodStart)
    val end: LocalDate get() = LocalDate.parse(periodEnd)
    val timeText: String get() = paid.format(DateTimeFormatter.ofPattern("h:mm a", Locale.ENGLISH))
}

@Dao
interface Store {
    @Query("SELECT * FROM clients ORDER BY name COLLATE NOCASE")
    fun clients(): Flow<List<Client>>

    @Query("SELECT * FROM payments ORDER BY paidAt DESC, id DESC")
    fun payments(): Flow<List<Payment>>

    @Insert suspend fun add(client: Client): Long
    @Update suspend fun update(client: Client)
    @Query("DELETE FROM clients WHERE id = :id") suspend fun deleteClient(id: Long)

    @Insert suspend fun add(payment: Payment): Long
    @Update suspend fun update(payment: Payment)
    @Query("DELETE FROM payments WHERE id = :id") suspend fun deletePayment(id: Long)

    /** Saves a payment, first creating the client if this is their first one. */
    @Transaction
    suspend fun save(payment: Payment): Long {
        val linked = if (payment.clientId != null || payment.id != 0L) payment
        else payment.copy(clientId = add(Client(name = payment.clientName, phone = payment.phone)))
        if (linked.id != 0L) {
            update(linked)
            return linked.id
        }
        return add(linked)
    }
}

@Database(entities = [Client::class, Payment::class], version = 1, exportSchema = false)
abstract class AppDatabase : RoomDatabase() {
    abstract fun store(): Store

    companion object {
        @Volatile private var instance: AppDatabase? = null
        fun get(context: Context) = instance ?: synchronized(this) {
            instance ?: Room.databaseBuilder(context.applicationContext, AppDatabase::class.java, "repreceipt.db")
                .build().also { instance = it }
        }
    }
}

data class Business(
    val gym: String = "",
    val instructor: String = "",
    val phone: String = "",
    val currency: String = "",
    val countryCode: String = "",
    val footer: String = "Thank you for training with us.",
) {
    val ready get() = gym.isNotBlank() && currency.isNotBlank()
}

class BusinessPrefs(context: Context) {
    private val prefs = context.getSharedPreferences("business", Context.MODE_PRIVATE)

    fun load(): Business {
        val d = Business()
        val localCurrency = runCatching { Currency.getInstance(Locale.getDefault()).currencyCode }.getOrNull()
        return Business(
            gym = prefs.getString("gym", null) ?: d.gym,
            instructor = prefs.getString("instructor", null) ?: d.instructor,
            phone = prefs.getString("phone", null) ?: d.phone,
            currency = prefs.getString("currency", null) ?: localCurrency.orEmpty(),
            countryCode = prefs.getString("countryCode", null) ?: d.countryCode,
            footer = prefs.getString("footer", null) ?: d.footer,
        )
    }

    fun save(b: Business) = prefs.edit()
        .putString("gym", b.gym).putString("instructor", b.instructor).putString("phone", b.phone)
        .putString("currency", b.currency).putString("countryCode", b.countryCode).putString("footer", b.footer)
        .apply()
}
